package config

import (
	"os"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"testing"
	"time"
)

func TestLoadDefaults(t *testing.T) {
	t.Parallel()

	cfg, err := Load(func(string) (string, bool) { return "", false })
	if err != nil {
		t.Fatalf("Load() error = %v", err)
	}
	if cfg.Hosted {
		t.Fatal("hosted pages must be opt-in")
	}
	if got, want := cfg.BaseURL.String(), "http://localhost:8080"; got != want {
		t.Errorf("BaseURL = %q, want %q", got, want)
	}
	if got, want := cfg.ListenAddr, "127.0.0.1:8080"; got != want {
		t.Errorf("ListenAddr = %q, want %q", got, want)
	}
	if cfg.DefaultExpiry != 24*time.Hour {
		t.Errorf("DefaultExpiry = %s, want 24h", cfg.DefaultExpiry)
	}
	if got, want := cfg.AllowedExpiryIDs, []string{"1h", "24h", "72h"}; !slices.Equal(got, want) {
		t.Errorf("AllowedExpiryIDs = %v, want %v", got, want)
	}
	if !cfg.LiveEnabled || cfg.LiveRoomLifetime != 24*time.Hour || cfg.LiveMaxTabs != 8 || cfg.LiveMaxBytes != 1<<20 || cfg.LiveMaxWriters != 10 || cfg.LiveMaxViewers != 100 || cfg.LiveMaxParticipants != 110 || cfg.LiveMaxMessageBytes != 64<<10 {
		t.Fatalf("live defaults = enabled %t lifetime %s, tabs %d, bytes %d, writers %d, viewers %d, participants %d, message bytes %d", cfg.LiveEnabled, cfg.LiveRoomLifetime, cfg.LiveMaxTabs, cfg.LiveMaxBytes, cfg.LiveMaxWriters, cfg.LiveMaxViewers, cfg.LiveMaxParticipants, cfg.LiveMaxMessageBytes)
	}
	if cfg.LiveHeartbeatInterval != 20*time.Second || cfg.LiveReconnectGrace != 30*time.Second || cfg.LiveParticipantTimeout != 60*time.Second || cfg.LiveMaxConnections != 1000 {
		t.Fatalf("live connection defaults = heartbeat %s, reconnect %s, participant timeout %s, connections %d", cfg.LiveHeartbeatInterval, cfg.LiveReconnectGrace, cfg.LiveParticipantTimeout, cfg.LiveMaxConnections)
	}
	if cfg.LiveSnapshotLimits != (LiveSnapshotLimits{MaxRows: 1000, MaxBytes: 4 << 20}) {
		t.Fatalf("live snapshot defaults = %#v", cfg.LiveSnapshotLimits)
	}
	if cfg.LiveCreateRate.Count != 10 || cfg.LiveUnlockRate.Count != 10 || cfg.LiveConnectionRate.Count != 60 || cfg.LiveMessageRate.Count != 2400 {
		t.Fatalf("live rate defaults = create %#v unlock %#v connection %#v message %#v", cfg.LiveCreateRate, cfg.LiveUnlockRate, cfg.LiveConnectionRate, cfg.LiveMessageRate)
	}
}

func TestHostedModeIsExplicit(t *testing.T) {
	t.Parallel()
	cfg, err := Load(func(key string) (string, bool) {
		if key == "FAINTLY_HOSTED" {
			return "true", true
		}
		return "", false
	})
	if err != nil || !cfg.Hosted {
		t.Fatalf("hosted mode = %t, error = %v", cfg.Hosted, err)
	}
}

func TestLoadRejectsDataFile(t *testing.T) {
	t.Parallel()
	path := filepath.Join(t.TempDir(), "not-a-directory")
	if err := os.WriteFile(path, nil, 0o600); err != nil {
		t.Fatal(err)
	}

	_, err := Load(func(key string) (string, bool) {
		if key == "FAINTLY_DATA_DIR" {
			return path, true
		}
		return "", false
	})
	if err == nil || !strings.Contains(err.Error(), "FAINTLY_DATA_DIR") {
		t.Fatalf("Load() error = %v, want data-directory error", err)
	}
}

func TestLoadRejectsInvalidConfiguration(t *testing.T) {
	t.Parallel()

	tests := []struct {
		name  string
		key   string
		value string
	}{
		{"base URL", "FAINTLY_BASE_URL", "ftp://example.com"},
		{"listen address", "FAINTLY_LISTEN_ADDR", "not-an-address"},
		{"data path", "FAINTLY_DATA_DIR", "\x00"},
		{"paste limit", "FAINTLY_MAX_PASTE_BYTES", "1048577"},
		{"default expiry", "FAINTLY_DEFAULT_EXPIRY", "73h"},
		{"allowed expiry beyond 72 hours", "FAINTLY_ALLOWED_EXPIRIES", "73h"},
		{"allowed expiry", "FAINTLY_ALLOWED_EXPIRIES", "1h,1h"},
		{"rate", "FAINTLY_CREATE_RATE", "fifteen/hour"},
		{"consume rate", "FAINTLY_CONSUME_RATE", "fifteen/hour"},
		{"trusted proxy", "FAINTLY_TRUSTED_PROXIES", "not-a-cidr"},
		{"hosted switch", "FAINTLY_HOSTED", "sometimes"},
		{"creation switch", "FAINTLY_CREATION_ENABLED", "sometimes"},
		{"timeout", "FAINTLY_SHUTDOWN_TIMEOUT", "0s"},
		{"live lifetime", "FAINTLY_LIVE_ROOM_LIFETIME", "25h"},
		{"live tabs", "FAINTLY_LIVE_MAX_TABS", "65"},
		{"live bytes", "FAINTLY_LIVE_MAX_BYTES", "0"},
		{"live enabled", "FAINTLY_LIVE_ENABLED", "sometimes"},
		{"live writers", "FAINTLY_LIVE_MAX_WRITERS", "0"},
		{"live viewers", "FAINTLY_LIVE_MAX_VIEWERS", "257"},
		{"live participants", "FAINTLY_LIVE_MAX_PARTICIPANTS", "257"},
		{"live message bytes", "FAINTLY_LIVE_MAX_MESSAGE_BYTES", "1048577"},
		{"live heartbeat", "FAINTLY_LIVE_HEARTBEAT_INTERVAL", "1s"},
		{"live reconnect grace", "FAINTLY_LIVE_RECONNECT_GRACE", "1s"},
		{"live participant timeout", "FAINTLY_LIVE_PARTICIPANT_TIMEOUT", "1s"},
		{"live create rate", "FAINTLY_LIVE_CREATE_RATE", "bad"},
		{"live snapshot limits", "FAINTLY_LIVE_SNAPSHOT_LIMITS", "1000"},
		{"live connections", "FAINTLY_LIVE_MAX_CONNECTIONS", "10001"},
	}

	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			_, err := Load(func(key string) (string, bool) {
				if key == test.key {
					return test.value, true
				}
				return "", false
			})
			if err == nil {
				t.Fatal("Load() error = nil")
			}
			if !strings.Contains(err.Error(), test.key) {
				t.Errorf("Load() error = %q, want it to mention %s", err, test.key)
			}
		})
	}
}

func TestLoadLiveLimits(t *testing.T) {
	t.Parallel()

	cfg, err := Load(func(key string) (string, bool) {
		values := map[string]string{
			"FAINTLY_LIVE_ROOM_LIFETIME":       "12h",
			"FAINTLY_LIVE_MAX_TABS":            "16",
			"FAINTLY_LIVE_MAX_BYTES":           "2097152",
			"FAINTLY_LIVE_MAX_WRITERS":         "12",
			"FAINTLY_LIVE_MAX_VIEWERS":         "52",
			"FAINTLY_LIVE_MAX_PARTICIPANTS":    "64",
			"FAINTLY_LIVE_MAX_MESSAGE_BYTES":   "131072",
			"FAINTLY_LIVE_HEARTBEAT_INTERVAL":  "30s",
			"FAINTLY_LIVE_RECONNECT_GRACE":     "45s",
			"FAINTLY_LIVE_PARTICIPANT_TIMEOUT": "90s",
			"FAINTLY_LIVE_CREATE_RATE":         "20/1h",
			"FAINTLY_LIVE_UNLOCK_RATE":         "12/10m",
			"FAINTLY_LIVE_CONNECTION_RATE":     "120/1m",
			"FAINTLY_LIVE_MESSAGE_RATE":        "1200/1m",
			"FAINTLY_LIVE_MAX_CONNECTIONS":     "2000",
			"FAINTLY_LIVE_SNAPSHOT_LIMITS":     "2000/8388608",
		}
		value, ok := values[key]
		return value, ok
	})
	if err != nil {
		t.Fatal(err)
	}
	if cfg.LiveRoomLifetime != 12*time.Hour || cfg.LiveMaxTabs != 16 || cfg.LiveMaxBytes != 2<<20 || cfg.LiveMaxWriters != 12 || cfg.LiveMaxViewers != 52 || cfg.LiveMaxParticipants != 64 || cfg.LiveMaxMessageBytes != 128<<10 || cfg.LiveHeartbeatInterval != 30*time.Second || cfg.LiveReconnectGrace != 45*time.Second || cfg.LiveParticipantTimeout != 90*time.Second || cfg.LiveMaxConnections != 2000 {
		t.Fatalf("live limits = %#v", cfg)
	}
	if cfg.LiveSnapshotLimits != (LiveSnapshotLimits{MaxRows: 2000, MaxBytes: 8 << 20}) {
		t.Fatalf("live snapshot limits = %#v", cfg.LiveSnapshotLimits)
	}
}

func TestLoadLiveContentLimitBelowAndAboveFormerDefault(t *testing.T) {
	t.Parallel()

	for _, maxBytes := range []string{"524288", "2097152"} {
		t.Run(maxBytes, func(t *testing.T) {
			t.Parallel()
			cfg, err := Load(func(key string) (string, bool) {
				if key == "FAINTLY_LIVE_MAX_BYTES" {
					return maxBytes, true
				}
				return "", false
			})
			if err != nil {
				t.Fatal(err)
			}
			if got := strconv.FormatInt(cfg.LiveMaxBytes, 10); got != maxBytes {
				t.Fatalf("LiveMaxBytes = %s, want %s", got, maxBytes)
			}
		})
	}
}

func TestLoadRejectsIncoherentLiveLimits(t *testing.T) {
	t.Parallel()

	_, err := Load(func(key string) (string, bool) {
		values := map[string]string{
			"FAINTLY_LIVE_MAX_BYTES":         "1024",
			"FAINTLY_LIVE_MAX_MESSAGE_BYTES": "2048",
		}
		value, ok := values[key]
		return value, ok
	})
	if err == nil || !strings.Contains(err.Error(), "FAINTLY_LIVE_MAX_MESSAGE_BYTES") {
		t.Fatalf("Load() error = %v, want max-message incoherence", err)
	}

	_, err = Load(func(key string) (string, bool) {
		values := map[string]string{
			"FAINTLY_LIVE_MAX_BYTES":       "2097152",
			"FAINTLY_LIVE_SNAPSHOT_LIMITS": "1000/1048576",
		}
		value, ok := values[key]
		return value, ok
	})
	if err == nil || !strings.Contains(err.Error(), "FAINTLY_LIVE_SNAPSHOT_LIMITS") {
		t.Fatalf("Load() error = %v, want snapshot incoherence", err)
	}

	_, err = Load(func(key string) (string, bool) {
		values := map[string]string{
			"FAINTLY_LIVE_MAX_WRITERS":      "10",
			"FAINTLY_LIVE_MAX_VIEWERS":      "100",
			"FAINTLY_LIVE_MAX_PARTICIPANTS": "109",
		}
		value, ok := values[key]
		return value, ok
	})
	if err == nil || !strings.Contains(err.Error(), "FAINTLY_LIVE_MAX_PARTICIPANTS") {
		t.Fatalf("Load() error = %v, want capacity incoherence", err)
	}

	_, err = Load(func(key string) (string, bool) {
		values := map[string]string{
			"FAINTLY_LIVE_HEARTBEAT_INTERVAL":  "40s",
			"FAINTLY_LIVE_PARTICIPANT_TIMEOUT": "60s",
		}
		value, ok := values[key]
		return value, ok
	})
	if err == nil || !strings.Contains(err.Error(), "FAINTLY_LIVE_PARTICIPANT_TIMEOUT") {
		t.Fatalf("Load() error = %v, want heartbeat/participant timeout incoherence", err)
	}

	_, err = Load(func(key string) (string, bool) {
		values := map[string]string{
			"FAINTLY_LIVE_RECONNECT_GRACE":     "60s",
			"FAINTLY_LIVE_PARTICIPANT_TIMEOUT": "60s",
		}
		value, ok := values[key]
		return value, ok
	})
	if err == nil || !strings.Contains(err.Error(), "FAINTLY_LIVE_RECONNECT_GRACE") {
		t.Fatalf("Load() error = %v, want reconnect/participant timeout incoherence", err)
	}
}

func TestLoadDisablesLiveWithoutLoadingLiveLimits(t *testing.T) {
	t.Parallel()

	cfg, err := Load(func(key string) (string, bool) {
		if key == "FAINTLY_LIVE_ENABLED" {
			return "false", true
		}
		if key == "FAINTLY_LIVE_MAX_WRITERS" {
			return "not-used", true
		}
		return "", false
	})
	if err != nil {
		t.Fatal(err)
	}
	if cfg.LiveEnabled {
		t.Fatal("LiveEnabled = true, want false")
	}
}

func TestLoadAccepts72HourExpiry(t *testing.T) {
	t.Parallel()

	cfg, err := Load(func(key string) (string, bool) {
		if key == "FAINTLY_ALLOWED_EXPIRIES" {
			return "72h", true
		}
		if key == "FAINTLY_DEFAULT_EXPIRY" {
			return "72h", true
		}
		return "", false
	})
	if err != nil {
		t.Fatalf("Load() error = %v", err)
	}
	if cfg.DefaultExpiry != 72*time.Hour {
		t.Errorf("DefaultExpiry = %s, want 72h", cfg.DefaultExpiry)
	}
}

func TestLoadRequiresDefaultExpiryToBeAllowed(t *testing.T) {
	t.Parallel()

	_, err := Load(func(key string) (string, bool) {
		switch key {
		case "FAINTLY_ALLOWED_EXPIRIES":
			return "1h", true
		case "FAINTLY_DEFAULT_EXPIRY":
			return "24h", true
		default:
			return "", false
		}
	})
	if err == nil || !strings.Contains(err.Error(), "FAINTLY_DEFAULT_EXPIRY") {
		t.Fatalf("Load() error = %v, want default-expiry error", err)
	}
}
