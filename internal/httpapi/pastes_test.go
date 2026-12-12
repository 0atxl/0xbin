package httpapi

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"net/netip"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/0atxl/faintly/internal/paste"
)

func TestPlaintextCreateContract(t *testing.T) {
	created := testPaste()
	service := &fakePasteService{created: created}
	handler := NewHandler(testConfig(t), service)
	recorder := httptest.NewRecorder()
	request := httptest.NewRequest(http.MethodPost, "/api/v1/pastes", strings.NewReader(`{"mode":"plaintext","payload":{"version":1,"title":"Example","language":"go","content":"package main\n"},"expiry":"1h"}`))
	request.Header.Set("Content-Type", "application/json")
	handler.ServeHTTP(recorder, request)

	if recorder.Code != http.StatusCreated {
		t.Fatalf("status = %d, want %d: %s", recorder.Code, http.StatusCreated, recorder.Body.String())
	}
	if recorder.Header().Get("Cache-Control") != "no-store" {
		t.Error("create response must not be cached")
	}
	if service.input.Expiry != "1h" || service.input.Payload.Content != "package main\n" || service.input.BurnAfterRead {
		t.Fatalf("service input = %#v", service.input)
	}
	var response createPasteResponse
	if err := json.Unmarshal(recorder.Body.Bytes(), &response); err != nil {
		t.Fatal(err)
	}
	if response.Slug != created.Slug || response.URL != "http://localhost:8080/quietbrightotter" || !response.ExpiresAt.Equal(created.ExpiresAt) {
		t.Fatalf("response = %#v", response)
	}
}

func TestPlaintextCreateErrors(t *testing.T) {
	tests := []struct {
		name       string
		body       string
		serviceErr error
		status     int
		code       string
	}{
		{name: "malformed JSON", body: `{`, status: http.StatusBadRequest, code: "invalid_request"},
		{name: "unknown field", body: `{"mode":"plaintext","payload":{"version":1,"content":"x"},"expiry":"1h","extra":true}`, status: http.StatusBadRequest, code: "invalid_request"},
		{name: "encrypted mode", body: `{"mode":"encrypted","payload":{"version":1,"content":"x"},"expiry":"1h"}`, status: http.StatusBadRequest, code: "invalid_request"},
		{name: "content too large", body: `{"mode":"plaintext","payload":{"version":1,"content":"x"},"expiry":"1h"}`, serviceErr: paste.ErrPayloadTooLarge, status: http.StatusRequestEntityTooLarge, code: "payload_too_large"},
		{name: "temporary failure", body: `{"mode":"plaintext","payload":{"version":1,"content":"x"},"expiry":"1h"}`, serviceErr: errors.New("database unavailable"), status: http.StatusServiceUnavailable, code: "service_unavailable"},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			service := &fakePasteService{createErr: test.serviceErr}
			recorder := httptest.NewRecorder()
			NewHandler(testConfig(t), service).ServeHTTP(recorder, httptest.NewRequest(http.MethodPost, "/api/v1/pastes", strings.NewReader(test.body)))
			assertError(t, recorder, test.status, test.code)
		})
	}
}

func TestPlaintextCreateAcceptsEscapedContentAtDecodedLimit(t *testing.T) {
	cfg := testConfig(t)
	cfg.MaxPasteBytes = 8 << 10
	content := strings.Repeat("\x00", int(cfg.MaxPasteBytes))
	payload, err := json.Marshal(paste.PlaintextPayload{Version: paste.PlaintextVersion, Content: content})
	if err != nil {
		t.Fatal(err)
	}
	body, err := json.Marshal(createPasteRequest{Mode: "plaintext", Payload: payload, Expiry: "1h"})
	if err != nil {
		t.Fatal(err)
	}
	service := &fakePasteService{created: testPaste()}
	recorder := httptest.NewRecorder()
	NewHandler(cfg, service).ServeHTTP(recorder, httptest.NewRequest(http.MethodPost, "/api/v1/pastes", strings.NewReader(string(body))))
	if recorder.Code != http.StatusCreated {
		t.Fatalf("status = %d: %s", recorder.Code, recorder.Body.String())
	}
	if service.input.Payload.Content != content {
		t.Fatal("escaped content was changed before validation")
	}
}

func TestPlaintextGetAndRawContract(t *testing.T) {
	result := testPaste()
	handler := NewHandler(testConfig(t), &fakePasteService{result: result})

	t.Run("get", func(t *testing.T) {
		recorder := httptest.NewRecorder()
		handler.ServeHTTP(recorder, httptest.NewRequest(http.MethodGet, "/api/v1/pastes/quietbrightotter", nil))
		if recorder.Code != http.StatusOK || recorder.Header().Get("Cache-Control") != "no-store" || recorder.Header().Get("X-Robots-Tag") != "noindex, nofollow, noarchive" {
			t.Fatalf("status/headers = %d %#v", recorder.Code, recorder.Header())
		}
		var response pasteResponse
		if err := json.Unmarshal(recorder.Body.Bytes(), &response); err != nil {
			t.Fatal(err)
		}
		if response.Payload == nil || response.Payload.Content != result.Payload.Content {
			t.Fatalf("content = %q", response.Payload.Content)
		}
	})

	t.Run("raw", func(t *testing.T) {
		recorder := httptest.NewRecorder()
		handler.ServeHTTP(recorder, httptest.NewRequest(http.MethodGet, "/api/v1/pastes/quietbrightotter/raw", nil))
		if recorder.Code != http.StatusOK || recorder.Header().Get("Content-Type") != "text/plain; charset=utf-8" || recorder.Header().Get("X-Content-Type-Options") != "nosniff" || recorder.Body.String() != result.Payload.Content {
			t.Fatalf("status/headers/body = %d %#v %q", recorder.Code, recorder.Header(), recorder.Body.String())
		}
	})
}

func TestRateLimitedPasteReadsDoNotRetrieve(t *testing.T) {
	for _, route := range []struct {
		name   string
		suffix string
	}{
		{name: "get", suffix: ""},
		{name: "raw", suffix: "/raw"},
	} {
		for _, test := range []struct {
			name   string
			slug   string
			getErr error
		}{
			{name: "existing slug", slug: "quietbrightotter"},
			{name: "missing slug", slug: "missingbrightotter", getErr: paste.ErrNotFound},
		} {
			t.Run(route.name+"/"+test.name, func(t *testing.T) {
				cfg := testConfig(t)
				cfg.ReadRate.Count = 1
				cfg.ReadRate.Window = time.Hour
				service := &fakePasteService{result: testPaste()}
				handler := NewHandler(cfg, service)

				recorder := httptest.NewRecorder()
				handler.ServeHTTP(recorder, httptest.NewRequest(http.MethodGet, "/api/v1/pastes/quietbrightotter"+route.suffix, nil))
				if recorder.Code != http.StatusOK {
					t.Fatalf("first read status = %d: %s", recorder.Code, recorder.Body.String())
				}
				service.getErr = test.getErr

				recorder = httptest.NewRecorder()
				handler.ServeHTTP(recorder, httptest.NewRequest(http.MethodGet, "/api/v1/pastes/"+test.slug+route.suffix, nil))
				assertError(t, recorder, http.StatusTooManyRequests, "rate_limited")
				if service.getCalls != 1 {
					t.Fatalf("GetActive calls = %d, want 1", service.getCalls)
				}
			})
		}
	}
}

func TestExhaustedMissPenaltyDeniesBeforeRetrieval(t *testing.T) {
	cfg := testConfig(t)
	cfg.ReadRate.Count = 100
	cfg.MissRate.Count = 6
	cfg.MissRate.Window = time.Hour
	service := &fakePasteService{getErr: paste.ErrNotFound}
	handler := NewHandler(cfg, service)
	for range 5 {
		recorder := httptest.NewRecorder()
		handler.ServeHTTP(recorder, httptest.NewRequest(http.MethodGet, "/api/v1/pastes/missingbrightotter", nil))
		assertError(t, recorder, http.StatusNotFound, "not_found")
	}
	if service.getCalls != 5 {
		t.Fatalf("miss GetActive calls = %d, want 5", service.getCalls)
	}

	service.getErr = nil
	service.result = testPaste()
	recorder := httptest.NewRecorder()
	handler.ServeHTTP(recorder, httptest.NewRequest(http.MethodGet, "/api/v1/pastes/quietbrightotter", nil))
	assertError(t, recorder, http.StatusTooManyRequests, "rate_limited")
	if service.getCalls != 5 {
		t.Fatalf("penalized hit GetActive calls = %d, want 5", service.getCalls)
	}
}

func TestMissBucketDeniesGETAndRawBeforeStorage(t *testing.T) {
	cfg := testConfig(t)
	cfg.ReadRate.Count = 100
	cfg.MissRate.Count = 3
	cfg.MissRate.Window = time.Hour
	service := &fakePasteService{getErr: paste.ErrNotFound}
	handler := NewHandler(cfg, service)

	for range 3 {
		recorder := httptest.NewRecorder()
		handler.ServeHTTP(recorder, httptest.NewRequest(http.MethodGet, "/api/v1/pastes/missingbrightotter", nil))
		assertError(t, recorder, http.StatusNotFound, "not_found")
	}

	for _, path := range []string{
		"/api/v1/pastes/missingbrightotter",
		"/api/v1/pastes/missingbrightotter/raw",
	} {
		recorder := httptest.NewRecorder()
		handler.ServeHTTP(recorder, httptest.NewRequest(http.MethodGet, path, nil))
		assertError(t, recorder, http.StatusTooManyRequests, "rate_limited")
		if recorder.Header().Get("Retry-After") == "" {
			t.Fatal("rate-limited response is missing Retry-After")
		}
	}
	if service.getCalls != 3 {
		t.Fatalf("GetActive calls = %d, want 3", service.getCalls)
	}
}

func TestSingleTokenMissBudgetRecoversAfterStreak(t *testing.T) {
	now := time.Unix(0, 0)
	cfg := testConfig(t)
	cfg.ReadRate.Count = 100
	cfg.MissRate.Count = 1
	cfg.MissRate.Window = time.Minute
	service := &fakePasteService{getErr: paste.ErrNotFound}
	handler := newHandlerWithAPIClock(cfg, service, nil, nil, nil, func() time.Time { return now })

	for range 5 {
		now = now.Add(time.Minute)
		recorder := httptest.NewRecorder()
		handler.ServeHTTP(recorder, httptest.NewRequest(http.MethodGet, "/api/v1/pastes/missingbrightotter", nil))
		assertError(t, recorder, http.StatusNotFound, "not_found")
	}
	now = now.Add(time.Minute)
	service.getErr = nil
	service.result = testPaste()

	recorder := httptest.NewRecorder()
	handler.ServeHTTP(recorder, httptest.NewRequest(http.MethodGet, "/api/v1/pastes/quietbrightotter", nil))
	if recorder.Code != http.StatusOK {
		t.Fatalf("refilled hit status = %d: %s", recorder.Code, recorder.Body.String())
	}
	if service.getCalls != 6 {
		t.Fatalf("refilled hit GetActive calls = %d, want 6", service.getCalls)
	}
}

func TestExhaustedMissBucketDeniesHitUntilRefill(t *testing.T) {
	now := time.Unix(0, 0)
	cfg := testConfig(t)
	cfg.ReadRate.Count = 100
	cfg.MissRate.Count = 3
	cfg.MissRate.Window = time.Hour
	service := &fakePasteService{getErr: paste.ErrNotFound}
	handler := newHandlerWithAPIClock(cfg, service, nil, nil, nil, func() time.Time { return now })

	for range 3 {
		recorder := httptest.NewRecorder()
		handler.ServeHTTP(recorder, httptest.NewRequest(http.MethodGet, "/api/v1/pastes/missingbrightotter", nil))
		assertError(t, recorder, http.StatusNotFound, "not_found")
	}
	service.getErr = nil
	service.result = testPaste()

	recorder := httptest.NewRecorder()
	handler.ServeHTTP(recorder, httptest.NewRequest(http.MethodGet, "/api/v1/pastes/quietbrightotter", nil))
	assertError(t, recorder, http.StatusTooManyRequests, "rate_limited")
	if service.getCalls != 3 {
		t.Fatalf("exhausted hit GetActive calls = %d, want 3", service.getCalls)
	}

	now = now.Add(time.Hour)
	recorder = httptest.NewRecorder()
	handler.ServeHTTP(recorder, httptest.NewRequest(http.MethodGet, "/api/v1/pastes/quietbrightotter", nil))
	if recorder.Code != http.StatusOK {
		t.Fatalf("refilled hit status = %d: %s", recorder.Code, recorder.Body.String())
	}
	if service.getCalls != 4 {
		t.Fatalf("refilled hit GetActive calls = %d, want 4", service.getCalls)
	}
}

func TestFifthConsecutiveMissConsumesTwoMissTokens(t *testing.T) {
	now := time.Unix(0, 0)
	cfg := testConfig(t)
	cfg.ReadRate.Count = 100
	cfg.MissRate.Count = 6
	cfg.MissRate.Window = time.Hour
	service := &fakePasteService{getErr: paste.ErrNotFound}
	handler := newHandlerWithAPIClock(cfg, service, nil, nil, nil, func() time.Time { return now })

	for range 5 {
		recorder := httptest.NewRecorder()
		handler.ServeHTTP(recorder, httptest.NewRequest(http.MethodGet, "/api/v1/pastes/missingbrightotter", nil))
		assertError(t, recorder, http.StatusNotFound, "not_found")
	}

	now = now.Add(10 * time.Minute)
	recorder := httptest.NewRecorder()
	handler.ServeHTTP(recorder, httptest.NewRequest(http.MethodGet, "/api/v1/pastes/missingbrightotter", nil))
	assertError(t, recorder, http.StatusTooManyRequests, "rate_limited")
	if service.getCalls != 5 {
		t.Fatalf("sixth miss GetActive calls = %d, want 5", service.getCalls)
	}
}

func TestEachStorageLookupConsumesOneReadToken(t *testing.T) {
	cfg := testConfig(t)
	cfg.ReadRate.Count = 3
	cfg.ReadRate.Window = time.Hour
	cfg.MissRate.Count = 100
	service := &fakePasteService{getErr: errors.New("database unavailable")}
	handler := NewHandler(cfg, service)

	for range 3 {
		recorder := httptest.NewRecorder()
		handler.ServeHTTP(recorder, httptest.NewRequest(http.MethodGet, "/api/v1/pastes/quietbrightotter", nil))
		assertError(t, recorder, http.StatusServiceUnavailable, "service_unavailable")
	}
	recorder := httptest.NewRecorder()
	handler.ServeHTTP(recorder, httptest.NewRequest(http.MethodGet, "/api/v1/pastes/quietbrightotter", nil))
	assertError(t, recorder, http.StatusTooManyRequests, "rate_limited")
	if service.getCalls != 3 {
		t.Fatalf("GetActive calls = %d, want 3", service.getCalls)
	}
}

func TestInvalidSlugDoesNotConsumeReadToken(t *testing.T) {
	cfg := testConfig(t)
	cfg.ReadRate.Count = 1
	cfg.ReadRate.Window = time.Hour
	service := &fakePasteService{result: testPaste()}
	handler := NewHandler(cfg, service)

	recorder := httptest.NewRecorder()
	handler.ServeHTTP(recorder, httptest.NewRequest(http.MethodGet, "/api/v1/pastes/INVALID", nil))
	assertError(t, recorder, http.StatusNotFound, "not_found")

	recorder = httptest.NewRecorder()
	handler.ServeHTTP(recorder, httptest.NewRequest(http.MethodGet, "/api/v1/pastes/quietbrightotter", nil))
	if recorder.Code != http.StatusOK {
		t.Fatalf("valid read status = %d: %s", recorder.Code, recorder.Body.String())
	}
	if service.getCalls != 1 {
		t.Fatalf("GetActive calls = %d, want 1", service.getCalls)
	}
}

func TestStorageFailuresAndForbiddenRawResultsDoNotCreateReadCredits(t *testing.T) {
	tests := []struct {
		name   string
		result paste.Paste
		status int
		code   string
		path   string
	}{
		{name: "storage failure", status: http.StatusServiceUnavailable, code: "service_unavailable", path: "/api/v1/pastes/quietbrightotter"},
		{name: "forbidden encrypted raw", result: testEncryptedPaste(), status: http.StatusNotFound, code: "not_found", path: "/api/v1/pastes/quietbrightotter/raw"},
		{name: "forbidden burn raw", result: func() paste.Paste { result := testPaste(); result.BurnAfterRead = true; return result }(), status: http.StatusNotFound, code: "not_found", path: "/api/v1/pastes/quietbrightotter/raw"},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			cfg := testConfig(t)
			cfg.ReadRate.Count = 1
			cfg.ReadRate.Window = time.Hour
			service := &fakePasteService{result: test.result}
			if test.name == "storage failure" {
				service.getErr = errors.New("database unavailable")
			}
			handler := NewHandler(cfg, service)

			recorder := httptest.NewRecorder()
			handler.ServeHTTP(recorder, httptest.NewRequest(http.MethodGet, test.path, nil))
			assertError(t, recorder, test.status, test.code)
			recorder = httptest.NewRecorder()
			handler.ServeHTTP(recorder, httptest.NewRequest(http.MethodGet, test.path, nil))
			assertError(t, recorder, http.StatusTooManyRequests, "rate_limited")
			if service.getCalls != 1 {
				t.Fatalf("GetActive calls = %d, want 1", service.getCalls)
			}
		})
	}
}

func TestConcurrentPasteReadsAreRaceSafe(t *testing.T) {
	cfg := testConfig(t)
	cfg.ReadRate.Count = 100
	cfg.MissRate.Count = 100
	service := &concurrentPasteService{}
	handler := NewHandler(cfg, service)

	var group sync.WaitGroup
	for range 32 {
		group.Go(func() {
			recorder := httptest.NewRecorder()
			handler.ServeHTTP(recorder, httptest.NewRequest(http.MethodGet, "/api/v1/pastes/missingbrightotter", nil))
			if recorder.Code != http.StatusNotFound {
				t.Errorf("concurrent read status = %d", recorder.Code)
			}
		})
	}
	group.Wait()
	if got := service.getCalls.Load(); got != 32 {
		t.Fatalf("GetActive calls = %d, want 32", got)
	}
}

func TestSmallPasteLimitAcceptsMaximumEncryptedEnvelope(t *testing.T) {
	created := testEncryptedPaste()
	service := &fakePasteService{encryptedCreated: created, result: created}
	cfg := testConfig(t)
	cfg.MaxPasteBytes = 128
	handler := NewHandler(cfg, service)
	limit, err := paste.EncryptedPayloadLimit(cfg.MaxPasteBytes)
	if err != nil {
		t.Fatal(err)
	}
	body := `{"mode":"encrypted","payload":{"version":1,"algorithm":"A256GCM","iv":"AAECAwQFBgcICQoL","ciphertext":"` + base64.RawURLEncoding.EncodeToString(make([]byte, limit)) + `"},"expiry":"1h"}`
	recorder := httptest.NewRecorder()
	handler.ServeHTTP(recorder, httptest.NewRequest(http.MethodPost, "/api/v1/pastes", strings.NewReader(body)))
	if recorder.Code != http.StatusCreated || service.encryptedCreateCalls != 1 {
		t.Fatalf("create status/calls = %d/%d: %s", recorder.Code, service.encryptedCreateCalls, recorder.Body.String())
	}
}

func TestEncryptedCreateAndRetrieveContract(t *testing.T) {
	created := testEncryptedPaste()
	service := &fakePasteService{encryptedCreated: created, result: created}
	handler := NewHandler(testConfig(t), service)
	body := `{"mode":"encrypted","payload":{"version":1,"algorithm":"A256GCM","iv":"AAECAwQFBgcICQoL","ciphertext":"AAECAwQFBgcICQoLDA0ODw"},"expiry":"1h"}`
	recorder := httptest.NewRecorder()
	handler.ServeHTTP(recorder, httptest.NewRequest(http.MethodPost, "/api/v1/pastes", strings.NewReader(body)))
	if recorder.Code != http.StatusCreated || service.encryptedCreateCalls != 1 {
		t.Fatalf("create status/calls = %d/%d: %s", recorder.Code, service.encryptedCreateCalls, recorder.Body.String())
	}
	recorder = httptest.NewRecorder()
	handler.ServeHTTP(recorder, httptest.NewRequest(http.MethodGet, "/api/v1/pastes/quietbrightotter", nil))
	if recorder.Code != http.StatusOK {
		t.Fatalf("get status = %d: %s", recorder.Code, recorder.Body.String())
	}
	var response pasteResponse
	if err := json.Unmarshal(recorder.Body.Bytes(), &response); err != nil {
		t.Fatal(err)
	}
	if !response.IsEncrypted || response.Envelope == nil || *response.Envelope != *created.Envelope || response.Payload != nil || response.CryptoVersion == nil || *response.CryptoVersion != paste.CryptoVersion {
		t.Fatalf("encrypted response = %#v", response)
	}
}

func TestEncryptedCreateRejectsInvalidEnvelopeAndKey(t *testing.T) {
	tests := []string{
		`{"mode":"encrypted","payload":{"version":2,"algorithm":"A256GCM","iv":"AAECAwQFBgcICQoL","ciphertext":"AAECAwQFBgcICQoLDA0ODw"},"expiry":"1h"}`,
		`{"mode":"encrypted","payload":{"version":1,"algorithm":"A256GCM","iv":"AAECAwQFBgcICQoL","ciphertext":"AAECAwQFBgcICQoLDA0ODw","key":"AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8"},"expiry":"1h"}`,
		`{"mode":"encrypted","payload":{"version":1,"algorithm":"A256GCM","iv":"AAECAwQFBgcICQoL","ciphertext":"AAECAwQFBgcICQoLDA0ODw"},"expiry":"1h","key":"AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8"}`,
	}
	for _, body := range tests {
		service := &fakePasteService{}
		recorder := httptest.NewRecorder()
		NewHandler(testConfig(t), service).ServeHTTP(recorder, httptest.NewRequest(http.MethodPost, "/api/v1/pastes", strings.NewReader(body)))
		assertError(t, recorder, http.StatusBadRequest, "invalid_request")
		if service.encryptedCreateCalls != 0 {
			t.Fatal("server accepted an encryption key")
		}
	}
}

func TestRawEncryptedPasteIsNotFound(t *testing.T) {
	service := &fakePasteService{result: testEncryptedPaste()}
	recorder := httptest.NewRecorder()
	NewHandler(testConfig(t), service).ServeHTTP(recorder, httptest.NewRequest(http.MethodGet, "/api/v1/pastes/quietbrightotter/raw", nil))
	assertError(t, recorder, http.StatusNotFound, "not_found")
}

func TestBurnGetDoesNotExposeOrConsumeContent(t *testing.T) {
	result := testPaste()
	result.BurnAfterRead = true
	service := &fakePasteService{result: result}
	handler := NewHandler(testConfig(t), service)
	recorder := httptest.NewRecorder()
	handler.ServeHTTP(recorder, httptest.NewRequest(http.MethodGet, "/api/v1/pastes/quietbrightotter", nil))
	if recorder.Code != http.StatusOK || service.consumeCalls != 0 || strings.Contains(recorder.Body.String(), result.Payload.Content) {
		t.Fatalf("GET status/calls/body = %d/%d/%q", recorder.Code, service.consumeCalls, recorder.Body.String())
	}
	var confirmation burnConfirmationResponse
	if err := json.Unmarshal(recorder.Body.Bytes(), &confirmation); err != nil || !confirmation.BurnAfterRead || confirmation.IsEncrypted {
		t.Fatalf("burn confirmation = %#v, %v", confirmation, err)
	}
	recorder = httptest.NewRecorder()
	handler.ServeHTTP(recorder, httptest.NewRequest(http.MethodGet, "/api/v1/pastes/quietbrightotter/raw", nil))
	assertError(t, recorder, http.StatusNotFound, "not_found")
}

func TestConsumeContractAndNotFound(t *testing.T) {
	result := testPaste()
	result.BurnAfterRead = true
	service := &fakePasteService{consumed: result}
	handler := NewHandler(testConfig(t), service)
	recorder := httptest.NewRecorder()
	handler.ServeHTTP(recorder, httptest.NewRequest(http.MethodPost, "/api/v1/pastes/quietbrightotter/consume", nil))
	var response pasteResponse
	if err := json.Unmarshal(recorder.Body.Bytes(), &response); err != nil {
		t.Fatal(err)
	}
	if recorder.Code != http.StatusOK || service.consumeCalls != 1 || response.Payload == nil || response.Payload.Content != result.Payload.Content {
		t.Fatalf("consume status/calls/body = %d/%d/%q", recorder.Code, service.consumeCalls, recorder.Body.String())
	}
	service.consumeErr = paste.ErrNotFound
	recorder = httptest.NewRecorder()
	handler.ServeHTTP(recorder, httptest.NewRequest(http.MethodPost, "/api/v1/pastes/quietbrightotter/consume", nil))
	assertError(t, recorder, http.StatusNotFound, "not_found")
}

func TestPlaintextGetCollapsesInvalidMissingAndExpired(t *testing.T) {
	for _, path := range []string{"/api/v1/pastes/INVALID", "/api/v1/pastes/missingbrightotter", "/api/v1/pastes/expirebrightotter"} {
		t.Run(path, func(t *testing.T) {
			service := &fakePasteService{getErr: paste.ErrNotFound}
			recorder := httptest.NewRecorder()
			NewHandler(testConfig(t), service).ServeHTTP(recorder, httptest.NewRequest(http.MethodGet, path, nil))
			assertError(t, recorder, http.StatusNotFound, "not_found")
			if recorder.Header().Get("Cache-Control") != "no-store" {
				t.Error("not-found paste response must not be cached")
			}
		})
	}
}

func TestPlaintextCreateBoundsRequestBody(t *testing.T) {
	cfg := testConfig(t)
	cfg.MaxPasteBytes = 8 << 10
	service := &fakePasteService{}
	recorder := httptest.NewRecorder()
	content := strings.Repeat("\x00", int(cfg.MaxPasteBytes)+requestMetadataAllowance)
	payload, err := json.Marshal(paste.PlaintextPayload{Version: paste.PlaintextVersion, Content: content})
	if err != nil {
		t.Fatal(err)
	}
	body, err := json.Marshal(createPasteRequest{Mode: "plaintext", Payload: payload, Expiry: "1h"})
	if err != nil {
		t.Fatal(err)
	}
	NewHandler(cfg, service).ServeHTTP(recorder, httptest.NewRequest(http.MethodPost, "/api/v1/pastes", bytes.NewReader(body)))
	assertError(t, recorder, http.StatusRequestEntityTooLarge, "payload_too_large")
	if service.createCalls != 0 {
		t.Fatalf("CreatePlaintext calls = %d, want 0", service.createCalls)
	}
}

func TestCreationDisabledRejectsPasteCreatesBeforeParsing(t *testing.T) {
	cfg := testConfig(t)
	cfg.CreationEnabled = false
	service := &fakePasteService{}
	handler := NewHandler(cfg, service)
	tests := []string{
		`{`,
		`{"mode":"plaintext","payload":{"version":1,"content":"` + strings.Repeat("x", (1<<20)+(4<<10)+1) + `"},"expiry":"1h"}`,
		`{"mode":"encrypted","payload":{"version":1,"algorithm":"A256GCM","iv":"invalid","ciphertext":"invalid"},"expiry":"1h"}`,
	}
	for _, body := range tests {
		recorder := httptest.NewRecorder()
		handler.ServeHTTP(recorder, httptest.NewRequest(http.MethodPost, "/api/v1/pastes", strings.NewReader(body)))
		assertError(t, recorder, http.StatusServiceUnavailable, "service_unavailable")
		if recorder.Header().Get("Cache-Control") != "no-store" {
			t.Error("disabled create response must not be cached")
		}
	}
	if service.createCalls != 0 || service.encryptedCreateCalls != 0 {
		t.Fatalf("create calls = plaintext %d, encrypted %d; want zero", service.createCalls, service.encryptedCreateCalls)
	}
}

func TestCreationDisabledKeepsPasteReadsAndConsumesAvailable(t *testing.T) {
	cfg := testConfig(t)
	cfg.CreationEnabled = false
	result := testPaste()
	service := &fakePasteService{result: result, consumed: result}
	handler := NewHandler(cfg, service)

	for _, request := range []*http.Request{
		httptest.NewRequest(http.MethodGet, "/api/v1/pastes/quietbrightotter", nil),
		httptest.NewRequest(http.MethodPost, "/api/v1/pastes/quietbrightotter/consume", nil),
	} {
		recorder := httptest.NewRecorder()
		handler.ServeHTTP(recorder, request)
		if recorder.Code != http.StatusOK {
			t.Fatalf("%s %s status = %d: %s", request.Method, request.URL.Path, recorder.Code, recorder.Body.String())
		}
	}
	if service.consumeCalls != 1 {
		t.Fatalf("consume calls = %d, want 1", service.consumeCalls)
	}
}

func TestRateLimitReturnsRetryAfter(t *testing.T) {
	cfg := testConfig(t)
	cfg.CreateRate.Count = 1
	cfg.CreateRate.Window = time.Hour
	handler := NewHandler(cfg, &fakePasteService{created: testPaste()})
	body := `{"mode":"plaintext","payload":{"version":1,"content":"x"},"expiry":"1h"}`
	for attempt := 0; attempt < 2; attempt++ {
		recorder := httptest.NewRecorder()
		handler.ServeHTTP(recorder, httptest.NewRequest(http.MethodPost, "/api/v1/pastes", strings.NewReader(body)))
		if attempt == 0 && recorder.Code != http.StatusCreated {
			t.Fatalf("first status = %d", recorder.Code)
		}
		if attempt == 1 {
			assertError(t, recorder, http.StatusTooManyRequests, "rate_limited")
			if recorder.Header().Get("Retry-After") == "" {
				t.Fatal("rate-limited response is missing Retry-After")
			}
		}
	}
}

func TestTrustedTunnelSeparatesReadLimitsByVisitor(t *testing.T) {
	cfg := testConfig(t)
	cfg.TrustedProxies = []netip.Prefix{netip.MustParsePrefix("172.19.0.1/32")}
	cfg.ReadRate.Count = 1
	cfg.ReadRate.Window = time.Hour
	handler := NewHandler(cfg, &fakePasteService{result: testPaste()})
	for _, tc := range []struct {
		forwarded string
		want      int
	}{
		{"203.0.113.1", http.StatusOK},
		{"203.0.113.2", http.StatusOK},
		{"198.51.100.9, 203.0.113.1", http.StatusTooManyRequests},
	} {
		req := httptest.NewRequest(http.MethodGet, "/api/v1/pastes/quietbrightotter", nil)
		req.RemoteAddr = "172.19.0.1:1234"
		req.Header.Set("X-Forwarded-For", tc.forwarded)
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, req)
		if rec.Code != tc.want {
			t.Errorf("forwarded %q: got %d, want %d", tc.forwarded, rec.Code, tc.want)
		}
	}
}

func TestUntrustedForwardedIPCannotRotateRateLimitIdentity(t *testing.T) {
	cfg := testConfig(t)
	cfg.CreateRate.Count = 1
	cfg.CreateRate.Window = time.Hour
	handler := NewHandler(cfg, &fakePasteService{created: testPaste()})
	body := `{"mode":"plaintext","payload":{"version":1,"content":"x"},"expiry":"1h"}`
	for _, forwarded := range []string{"203.0.113.1", "203.0.113.2"} {
		recorder := httptest.NewRecorder()
		request := httptest.NewRequest(http.MethodPost, "/api/v1/pastes", strings.NewReader(body))
		request.RemoteAddr = "198.51.100.8:1234"
		request.Header.Set("X-Forwarded-For", forwarded)
		handler.ServeHTTP(recorder, request)
		if forwarded == "203.0.113.1" && recorder.Code != http.StatusCreated {
			t.Fatalf("first status = %d", recorder.Code)
		}
		if forwarded == "203.0.113.2" {
			assertError(t, recorder, http.StatusTooManyRequests, "rate_limited")
		}
	}
}

type fakePasteService struct {
	created              paste.Paste
	encryptedCreated     paste.Paste
	result               paste.Paste
	input                paste.CreatePlaintextInput
	createErr            error
	getErr               error
	consumed             paste.Paste
	consumeErr           error
	consumeCalls         int
	createCalls          int
	encryptedCreateCalls int
	getCalls             int
}

type concurrentPasteService struct {
	fakePasteService
	getCalls atomic.Int64
}

func (s *concurrentPasteService) GetActive(context.Context, string) (paste.Paste, error) {
	s.getCalls.Add(1)
	return paste.Paste{}, paste.ErrNotFound
}

func (s *fakePasteService) CreateEncrypted(_ context.Context, input paste.CreateEncryptedInput) (paste.Paste, error) {
	s.encryptedCreateCalls++
	if s.createErr != nil {
		return paste.Paste{}, s.createErr
	}
	return s.encryptedCreated, nil
}

func (s *fakePasteService) CreatePlaintext(_ context.Context, input paste.CreatePlaintextInput) (paste.Paste, error) {
	s.createCalls++
	s.input = input
	if s.createErr != nil {
		return paste.Paste{}, s.createErr
	}
	return s.created, nil
}

func (s *fakePasteService) GetActive(context.Context, string) (paste.Paste, error) {
	s.getCalls++
	if s.getErr != nil {
		return paste.Paste{}, s.getErr
	}
	return s.result, nil
}

func (s *fakePasteService) Consume(context.Context, string) (paste.Paste, error) {
	s.consumeCalls++
	if s.consumeErr != nil {
		return paste.Paste{}, s.consumeErr
	}
	return s.consumed, nil
}

func testPaste() paste.Paste {
	created := time.Date(2026, time.July, 16, 12, 0, 0, 0, time.UTC)
	return paste.Paste{Slug: "quietbrightotter", Payload: paste.PlaintextPayload{Version: 1, Title: "Example", Language: "go", Content: "package main\n"}, ContentSize: 13, CreatedAt: created, ExpiresAt: created.Add(time.Hour)}
}

func testEncryptedPaste() paste.Paste {
	created := time.Date(2026, time.July, 16, 12, 0, 0, 0, time.UTC)
	envelope := paste.CiphertextEnvelope{Version: paste.CryptoVersion, Algorithm: paste.CryptoAlgorithm, IV: "AAECAwQFBgcICQoL", Ciphertext: "AAECAwQFBgcICQoLDA0ODw"}
	return paste.Paste{Slug: "quietbrightotter", Envelope: &envelope, IsEncrypted: true, CryptoVersion: paste.CryptoVersion, ContentSize: 16, CreatedAt: created, ExpiresAt: created.Add(time.Hour)}
}
