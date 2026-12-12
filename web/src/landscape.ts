const rnd = (a: number, b = 1) => {
  const z = Math.sin(a * 73.1561 + b * 99.4171) * 12345.5678;
  return z - Math.floor(z);
};
const clamp = (t: number) => Math.max(0, Math.min(t, 1));
const choose = (chars: string, t: number) =>
  chars[Math.floor(t * chars.length) % chars.length];
const glyph = (
  ctx: CanvasRenderingContext2D,
  c: string,
  x: number,
  y: number,
  cold: string,
  alpha = 1,
) => {
  ctx.fillStyle = cold;
  ctx.globalAlpha = clamp(alpha);
  ctx.fillText(c, x, y);
};
export function terrain(canvas: HTMLCanvasElement, day: boolean) {
  const w = canvas.clientWidth,
    h = canvas.clientHeight;
  if (!w || !h) return null;
  const slim = w <= 680;
  const scale = Math.min(2, devicePixelRatio || 1);
  const base = document.createElement("canvas");
  base.width = canvas.width = Math.round(w * scale);
  base.height = canvas.height = Math.round(h * scale);
  const ctx = base.getContext("2d");
  if (!ctx) return null;
  ctx.scale(scale, scale);
  const H = slim ? 244 : h,
    top = h - H,
    shore = 0.745 * H + top,
    W = slim ? w : w * 0.67,
    X = w - W;
  const sky = day ? "#fcf8f1" : "#181719";
  const baseColor = day
    ? [sky, sky, "#fbe9ce", "#f9cc9b", "#f7d5ac", "#faf2e2", sky]
    : [sky, "#221f29", "#403453", "#926682", "#e8a3a2", "#33283f", sky];
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);
  let grad = ctx.createLinearGradient(0, top, 0, h);
  [0, 0.2, 0.42, 0.595, 0.704, 0.768, 1].forEach((n, i) =>
    grad.addColorStop(n, baseColor[i]),
  );
  ctx.fillStyle = grad;
  ctx.fillRect(0, top, w, H);
  const center = X + W * 0.54;
  const glint = ctx.createRadialGradient(
    center,
    shore - 18,
    0,
    center,
    shore - 18,
    Math.min(W * 0.41, H * 0.64),
  );
  glint.addColorStop(0, day ? "#fff2c5" : "#ffb079");
  glint.addColorStop(0.38, day ? "#ffd17c70" : "#fd788765");
  glint.addColorStop(1, day ? "#ffd17c00" : "#fd788700");
  ctx.fillStyle = glint;
  ctx.fillRect(0, top, w, H);
  const sy = slim ? 8.5 : 10,
    sx = sy * 0.6;
  ctx.font = sy + "px monospace";
  ctx.textBaseline = "middle";
  ctx.textAlign = "center";
  const stars: [number, number, string, number, number][] = [],
    waves: [number, number, string, string, number, number][] = [];
  const sunY = top + H * 0.503,
    sunRadius = Math.min(W * 0.112, H * 0.14);
  if (day) {
    ctx.fillStyle = "#ffefc7";
    ctx.beginPath();
    ctx.arc(center, sunY, sunRadius, 0, Math.PI * 2);
    ctx.fill();
  }
  for (let i = 0; i < (W * H) / 420; i++) {
    const x = rnd(i, 7),
      y = rnd(i, 18) * 0.58;
    const bright = rnd(i, 16);
    if (day && y < 0.32) continue;
    stars.push([
      X + x * W,
      top + y * H,
      bright > 0.96 ? "+" : bright > 0.89 ? "*" : ".",
      bright,
      rnd(i, 9) * 6,
    ]);
  }
  for (let j = 0; j < 12; j++) {
    const tx = X + W * rnd(j, 71),
      ty = top + H * (0.32 + rnd(j, 73) * 0.263);
    const length = 7 + Math.round((rnd(j, 122) * W * 0.104) / sx);
    for (let i = 0; i < length; i++) {
      const r = rnd(i, j + 37);
      if (r < 0.19) continue;
      const t = tx + i * sx;
      const height = Math.sin((Math.PI * i) / length);
      glyph(
        ctx,
        choose("=--__+:.", r),
        t,
        ty,
        day ? "#d6854b" : "#bd8dfe",
        0.18 + 0.64 * height * r,
      );
      if (height > 0.59 && r > 0.32)
        glyph(
          ctx,
          choose("..:--=", r),
          t,
          ty - sy * 0.8,
          day ? "#a14637" : "#837ed7",
          0.5 * r,
        );
    }
  }
  // Normalized ridges, farthest first. Cache the landscape beneath the animated sky and water.
  const points = [
    [
      [0, 0.51],
      [0.21, 0.48],
      [0.3, 0.38],
      [0.4, 0.515],
      [0.51, 0.6],
      [0.62, 0.49],
      [0.705, 0.335],
      [0.76, 0.423],
      [0.821, 0.308],
      [0.91, 0.456],
      [1.02, 0.304],
    ],
    [
      [0, 0.51],
      [0.12, 0.435],
      [0.19, 0.49],
      [0.23, 0.435],
      [0.36, 0.587],
      [0.45, 0.627],
      [0.56, 0.68],
      [0.65, 0.555],
      [0.726, 0.5],
      [0.798, 0.407],
      [0.913, 0.547],
      [1.02, 0.48],
    ],
    [
      [0, 0.73],
      [0.14, 0.49],
      [0.35, 0.672],
      [0.44, 0.71],
      [0.55, 0.747],
      [0.646, 0.698],
      [0.779, 0.572],
      [0.838, 0.615],
      [1.01, 0.449],
    ],
    [
      [0, 0.5],
      [0.22, 0.625],
      [0.34, 0.712],
      [0.435, 0.75],
      [0.63, 0.756],
      [0.78, 0.699],
      [0.883, 0.637],
      [1.01, 0.55],
    ],
  ];
  const stone = day
    ? [
        ["#f7d4ae", "#a04635", "#fff1c9", "#bb5f3c"],
        ["#d99360", "#a43b21", "#ffe5b5", "#ad3c28"],
        ["#b45637", "#71322b", "#ffd395", "#873d2c"],
        ["#6f3026", "#442329", "#f2ac75", "#4b2123"],
      ]
    : [
        ["#56498e", "#332a69", "#ffcbad", "#b89de9"],
        ["#322f71", "#1c2657", "#e98d83", "#808bea"],
        ["#1c2252", "#101942", "#ad86cd", "#636ace"],
        ["#0c1432", "#070d23", "#5360a9", "#343c7c"],
      ];
  const edge = (x: number, k: number) => {
    const p = points[k];
    let i = 1;
    while (i < p.length - 1 && x > p[i][0]) i++;
    const [u, v] = p[i - 1],
      [r, s] = p[i];
    return (
      top +
      H *
        (v +
          ((s - v) * (x - u)) / (r - u) +
          0.008 * Math.sin(x * 100 + k * 2) +
          0.006 * Math.cos(x * 199) +
          0.009 * (rnd(Math.floor(x * 140), k) - 0.5))
    );
  };
  for (let k = 0; k < 4; k++) {
    const colors = stone[k];
    ctx.globalAlpha = 1;
    ctx.fillStyle = colors[1];
    ctx.beginPath();
    ctx.moveTo(X, shore + 3);
    for (let x = 0; x <= W + 3; x += 2)
      ctx.lineTo(X + x, Math.min(shore + 3, edge(x / W, k)));
    ctx.lineTo(w + 1, shore + 3);
    ctx.fill();
    for (let i = 0; i < W / sx + 1; i++) {
      const x = i * sx,
        u = x / W,
        ridge = edge(u, k);
      const tilt = edge(u + 0.016, k) - edge(u - 0.016, k);
      for (let j = 0; ridge + j * sy < shore + 2; j++) {
        const py = ridge + sy * j,
          r = rnd(i + j * 6, k * 27 + j);
        const lit = tilt < 0 ? 1 : 0;
        const snow = (1 - j / (2 + (0.057 * H) / sy)) * (0.52 + lit * 0.45);
        const streak =
          Math.sin(i * 0.86 + j * 0.75 + Math.sin(j * 0.85 + i * 0.13)) * 0.28 +
          0.58;
        const point = r * 0.51 + streak * 0.43 + lit * 0.13;
        const rock =
          k < 2 && j < 2
            ? lit
              ? "/^*+~"
              : "^+*=."
            : lit
              ? "/+#%*;:"
              : "=:#%+*";
        ctx.fillStyle = colors[0];
        ctx.globalAlpha = 0.4 + lit * 0.25;
        ctx.fillRect(X + x - sx * 0.5, py, sx, Math.min(sy, shore + 3 - py));
        const bright = snow > 0.09 && point + snow > 0.96 && j < 6;
        glyph(
          ctx,
          choose(rock, r),
          X + x,
          py + 1,
          bright ? colors[2] : point > 0.56 ? colors[3] : colors[1],
          bright ? 0.91 : 0.32 + 0.56 * streak,
        );
      }
    }
  }
  const treeColor = day ? "#532722" : "#050b1d",
    treeLight = day ? "#a04227" : "#3b4286";
  for (let i = 0; i < Math.ceil(W / 6); i++) {
    const u = rnd(i, 209),
      xx = X + u * W;
    const bottom =
      shore + 2 - 0.12 * H * Math.pow(Math.abs(u - 0.53) * 1.88, 3);
    const extent =
      H *
      (0.01 +
        Math.pow(Math.abs(u - 0.54) * 2.05, 2.7) * (0.11 + 0.205 * rnd(i, 35)));
    if (u > 0.36 && u < 0.687) continue;
    const ty = bottom - extent;
    const st = 6;
    for (let j = 0; j <= extent / st; j++) {
      const canopy = Math.floor((0.4 + j * 0.21) * (1 - (j % 4) * 0.117));
      for (let dx = -canopy; dx <= canopy; dx++) {
        const c =
          j === 0 ? "^" : dx === 0 ? "|" : choose("#*/+%", rnd(i, j * 5 + dx));
        glyph(
          ctx,
          c,
          xx + dx * sx * 0.88,
          ty + j * st,
          dx === -canopy && rnd(i, j) > 0.64 ? treeLight : treeColor,
          0.96,
        );
      }
    }
  }
  for (let i = 0; i < Math.ceil((W * H) / 92); i++) {
    const r = rnd(i, 3),
      y = r * r,
      x = rnd(i, 12);
    const flash = Math.abs(x - 0.54) < (0.022 + 0.073 * y) * rnd(i, 912);
    const light = day
      ? flash
        ? "#ffeda1"
        : "#873729"
      : flash
        ? r > 0.4
          ? "#fe8964"
          : "#ffc598"
        : r < 0.45
          ? "#ff99ac"
          : "#9289ec";
    const px = X + x * W,
      py = shore + H * y * 0.188;
    const a = (flash ? 0.92 : 0.45) * rnd(i, 246) * (1 - y);
    const c = choose("-_-.=~", rnd(i, 10));
    if (i % 5 === 0 || flash) waves.push([px, py, c, light, a, i]);
    else glyph(ctx, c, px, py, light, a);
  }
  ctx.globalAlpha = 1;
  const scene = canvas.getContext("2d");
  if (!scene) return null;
  scene.scale(scale, scale);
  scene.font = ctx.font;
  scene.textBaseline = "middle";
  scene.textAlign = "center";
  let fade = scene.createLinearGradient(0, 0, w, 0);
  const limits = [0.33, 0.421, 0.66];
  fade.addColorStop(0, sky);
  fade.addColorStop(limits[0], sky);
  fade.addColorStop(limits[1], sky + "f7");
  fade.addColorStop(limits[1] + 0.092, sky + "a5");
  fade.addColorStop(limits[2], sky + "00");
  let fadeTop = scene.createLinearGradient(0, top, 0, h);
  fadeTop.addColorStop(0, sky);
  fadeTop.addColorStop(0.18, sky + "00");
  fadeTop.addColorStop(slim ? 0.68 : 0.77, sky + "00");
  fadeTop.addColorStop(slim ? 0.834 : 0.88, sky + "ef");
  fadeTop.addColorStop(1, sky);
  return function paint(t: number) {
    scene.globalAlpha = 1;
    scene.drawImage(base, 0, 0, w, h);
    for (const [x, y, c, s, p] of stars)
      glyph(
        scene,
        c,
        x,
        y,
        day ? "#b7622c" : s > 0.95 ? "#ffcfaa" : "#c1ceff",
        (0.48 + 0.5 * s) * (0.7 + 0.29 * Math.sin(t * 0.9 + p)),
      );
    for (const [x, y, c, color, a, i] of waves)
      glyph(
        scene,
        c,
        x + 2 * Math.sin(t + i),
        y,
        color,
        a * (0.6 + 0.39 * Math.cos(t * 1.6 + i)),
      );
    if (day) {
      // Clouds drift slowly behind the flock. Wrap individual banks beyond the canvas.
      for (let bank = 0; bank < 4; bank++) {
        const x = X + W * (((bank * 0.33 + t * 0.009) % 1.3) - 0.15);
        const y = top + H * (0.16 + 0.045 * bank);
        for (let j = 0; j < 36; j++) {
          const offset = rnd(j, bank + 1) - 0.5;
          glyph(
            scene,
            choose("~_-=.", rnd(j, 91)),
            x + offset * W * 0.23,
            y - (1 - 4 * offset * offset) * rnd(j, 51) * H * 0.04,
            "#b55e35",
            0.12 + 0.25 * rnd(j, 13),
          );
        }
      }
      // Stagger the wingbeats and glide out of sight before the next pass.
      const progress = (t / 23 + 0.53) % 1;
      const flight = X + W * (progress * 1.4 - 0.12);
      const altitude =
        top + H * (0.37 - 0.14 * progress + 0.024 * Math.sin(t * 0.65));
      const spread = Math.min(32, W * 0.041);
      for (let i = 0; i < 8; i++) {
        const rank = Math.ceil(i / 2);
        const x = flight - rank * spread + Math.sin(t * 0.7 + i) * 3;
        const y =
          altitude +
          (i % 2 ? 1 : -1) * rank * spread * 0.46 +
          Math.sin(t * 1.4 + i) * 2;
        const beat = Math.sin(t * 5 + i * 1.71);
        glyph(
          scene,
          beat > 0.52 ? "\\/" : beat < -0.52 ? "/\\" : "~~",
          x,
          y,
          "#74362d",
          0.92 - 0.08 * rank,
        );
      }
    } else {
      const px = X + W * (0.498 + 0.057 * Math.cos(t * 0.185 + 0.6)),
        py = top + H * (0.295 + 0.052 * Math.sin(t * 0.185 + 0.6));
      const tail = Math.min(W * 0.43, H * 1.19);
      const angle = (0.48 * H) / (0.44 * W);
      const glow = scene.createRadialGradient(px, py, 0, px, py, H * 0.12);
      glow.addColorStop(0, "#fff5c6");
      glow.addColorStop(0.11, "#ffb078ce");
      glow.addColorStop(0.44, "#ff71423d");
      glow.addColorStop(1, "#ff5a2600");
      scene.globalAlpha = 1;
      scene.fillStyle = glow;
      scene.fillRect(0, 0, w, h);
      const speed = t * 0.165;
      for (let i = 0; i < 560; i++) {
        const f = (rnd(i, 26) + speed) % 1;
        const spread =
          (rnd(i, 59) + rnd(i, 70) + rnd(i, 89) - 1.5) * (2 + H * 0.108 * f);
        const color =
          f < 0.075
            ? "#fff4bf"
            : f < 0.32
              ? "#ffae74"
              : f < 0.52
                ? "#f57774"
                : f < 0.75
                  ? "#d14e87"
                  : "#ba94f6";
        const ch = choose(f < 0.24 ? "*+#/=" : "/:.=~-", rnd(i, 45));
        glyph(
          scene,
          ch,
          px + tail * f,
          py - tail * f * angle + spread,
          color,
          (1 - f) * (0.48 + 0.55 * rnd(i, 6)) * 1,
        );
      }
      glyph(scene, "*", px, py, "#fffce4");
    }
    scene.globalAlpha = 1;
    if (!slim) {
      scene.fillStyle = fade;
      scene.fillRect(0, 0, w, h);
    }
    scene.fillStyle = fadeTop;
    scene.fillRect(0, top, w, H);
  };
}
