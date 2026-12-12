
"use client";

import { useEffect, useRef } from "react";

export type BackgroundMode = "auto" | "play" | "dim";

type Point = { x: number; y: number };
type Star = Point & { depth: number };
type Bolt = Point & { vx: number; vy: number; life: number };
type Spark = Bolt & { color: string; radius: number; duration: number };

type Enemy = Point & {
  kind: "alien" | "rock";
  centerX: number;
  radius: number;
  speed: number;
  phase: number;
  amplitude: number;
  angle: number;
  spin: number;
  outline: number[];
};

const TAU = Math.PI * 2;
const random = (low: number, high: number) => low + Math.random() * (high - low);
const clamp = (value: number, low: number, high: number) =>
  Math.max(low, Math.min(high, value));

function polygon(
  ctx: CanvasRenderingContext2D,
  points: number[][],
  fill: string | CanvasGradient,
  stroke?: string,
) {
  ctx.beginPath();
  ctx.moveTo(points[0][0], points[0][1]);
  for (const [x, y] of points.slice(1)) ctx.lineTo(x, y);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 0.85;
    ctx.stroke();
  }
}

function drawShip(
  ctx: CanvasRenderingContext2D,
  ship: Point,
  angle: number,
  time: number,
) {
  ctx.save();
  ctx.translate(ship.x, ship.y);
  ctx.rotate(angle + Math.PI / 2);

  const alloy = ctx.createLinearGradient(-17, -8, 19, 12);
  alloy.addColorStop(0, "#203d39");
  alloy.addColorStop(0.3, "#a4c8bb");
  alloy.addColorStop(0.46, "#29493e");
  alloy.addColorStop(0.72, "#638378");
  alloy.addColorStop(1, "#11241f");

  for (const side of [-1, 1]) {
    ctx.save();
    ctx.scale(side, 1);

    const plume = 12 + 5 * Math.sin(time * 37 + side);
    const flame = ctx.createLinearGradient(0, 10, 0, 17 + plume);
    flame.addColorStop(0, "#e1fff1");
    flame.addColorStop(0.35, "#00f59b");
    flame.addColorStop(1, "#00f59b00");
    ctx.shadowColor = "#00f59b";
    ctx.shadowBlur = 9;
    polygon(ctx, [[6, 11], [13, 11], [10, 17 + plume]], flame);
    ctx.shadowBlur = 0;

    polygon(ctx, [[3, -12], [12, -4], [27, 13], [26, 18], [9, 11]], alloy, "#86a99a");
    polygon(ctx, [[9, -2], [23, 12], [18, 11], [8, 5]], "#14784f");
    polygon(ctx, [[6, 4], [12, 5], [13, 13], [6, 13]], "#132c24", "#739487");

    ctx.fillStyle = "#93ffce";
    ctx.shadowColor = "#00f59b";
    ctx.shadowBlur = 7;
    ctx.fillRect(24, 13, 2.6, 3.6);
    ctx.restore();
  }

  polygon(ctx, [[0, -29], [7, -8], [8, 10], [0, 17], [-8, 10], [-7, -8]], alloy, "#b5dbcb");
  polygon(ctx, [[0, -24], [4, -7], [2, 12], [-2, 12], [-4, -7]], "#14714e");

  const glass = ctx.createLinearGradient(-5, -12, 5, 2);
  glass.addColorStop(0, "#e1fff9");
  glass.addColorStop(0.28, "#80ecd7");
  glass.addColorStop(0.67, "#167667");
  glass.addColorStop(1, "#092b2b");
  ctx.fillStyle = glass;
  ctx.beginPath();
  ctx.ellipse(0, -7, 4.1, 9.2, 0, 0, TAU);
  ctx.fill();
  ctx.restore();
}

function drawRock(ctx: CanvasRenderingContext2D, enemy: Enemy) {
  const r = enemy.radius;
  ctx.save();
  ctx.translate(enemy.x, enemy.y);
  ctx.rotate(enemy.angle);

  const stone = ctx.createLinearGradient(-r, -r, r, r);
  stone.addColorStop(0, "#aec5ac");
  stone.addColorStop(0.28, "#73897a");
  stone.addColorStop(0.64, "#374c45");
  stone.addColorStop(1, "#182923");

  ctx.beginPath();
  enemy.outline.forEach((scale, index) => {
    const angle = (index * TAU) / enemy.outline.length;
    const x = Math.cos(angle) * r * scale;
    const y = Math.sin(angle) * r * scale;
    if (index === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.closePath();
  ctx.fillStyle = stone;
  ctx.fill();
  ctx.lineWidth = 1;
  ctx.strokeStyle = "#b0c6ac91";
  ctx.stroke();
  ctx.clip();

  for (const [x, y, size] of [[-0.32, -0.24, 0.21], [0.35, 0.15, 0.16], [-0.12, 0.48, 0.11]]) {
    ctx.beginPath();
    ctx.ellipse(x * r, y * r, size * r, size * r * 0.7, -0.5, 0, TAU);
    ctx.fillStyle = "#263a32";
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(x * r, y * r, size * r, size * r * 0.7, -0.5, 0, Math.PI);
    ctx.strokeStyle = "#b7cbb275";
    ctx.stroke();
  }

  ctx.beginPath();
  ctx.moveTo(r * 0.15, -r);
  ctx.lineTo(-r * 0.04, -r * 0.44);
  ctx.lineTo(r * 0.15, -r * 0.2);
  ctx.lineTo(-r * 0.14, r * 0.17);
  ctx.moveTo(r * 0.15, -r * 0.2);
  ctx.lineTo(r * 0.49, -r * 0.33);
  ctx.strokeStyle = "#172b24";
  ctx.lineWidth = 1.3;
  ctx.stroke();
  ctx.restore();
}

function drawAlien(ctx: CanvasRenderingContext2D, enemy: Enemy) {
  const r = enemy.radius;
  const halo = ctx.createRadialGradient(enemy.x, enemy.y, 0, enemy.x, enemy.y, r * 1.75);
  halo.addColorStop(0, "#ab73ff40");
  halo.addColorStop(0.55, "#20dd9821");
  halo.addColorStop(1, "#00f59b00");
  ctx.fillStyle = halo;
  ctx.fillRect(enemy.x - 2 * r, enemy.y - 2 * r, 4 * r, 4 * r);
  ctx.font = `${Math.round(r * 1.8)}px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#cdaaff";
  ctx.fillText("👾", enemy.x, enemy.y);
}

function startScene(
  canvas: HTMLCanvasElement,
  ctx: CanvasRenderingContext2D,
  mode: BackgroundMode,
) {
  const stars: Star[] = [];
  const enemies: Enemy[] = [];
  const bolts: Bolt[] = [];
  const sparks: Spark[] = [];
  const ship: Point = { x: 0, y: 0 };
  const aim: Point = { x: 0, y: 0 };

  let width = 0;
  let height = 0;
  let pixelRatio = 1;
  let time = 0;
  let angle = -Math.PI / 2;
  let cooldown = 0;
  let spawnTimer = 0;
  let activePointer: number | null = null;
  let animation = 0;
  let previousTime = 0;

  function spawn(y: number) {
    const kind = Math.random() < 0.55 ? "alien" : "rock";
    const radius = kind === "alien" ? random(12, 17) : random(15, 28);
    const centerX = random(radius + 8, Math.max(radius + 8, width - radius - 8));
    enemies.push({
      kind,
      x: centerX,
      y,
      centerX,
      radius,
      speed: random(15, 32),
      phase: random(0, TAU),
      amplitude: kind === "alien" ? random(18, 65) : random(3, 12),
      angle: random(0, TAU),
      spin: random(-0.6, 0.6),
      outline: Array.from({ length: 13 }, () => random(0.76, 1)),
    });
  }

  function resize() {
    const bounds = canvas.getBoundingClientRect();
    const nextWidth = Math.max(1, bounds.width);
    const nextHeight = Math.max(1, bounds.height);
    const nextRatio = Math.min(window.devicePixelRatio || 1, 3);

    if (width === nextWidth && height === nextHeight && pixelRatio === nextRatio) return;

    const scaleX = width ? nextWidth / width : 1;
    const scaleY = height ? nextHeight / height : 1;
    const firstSize = width === 0;
    width = nextWidth;
    height = nextHeight;
    pixelRatio = nextRatio;
    canvas.width = Math.round(width * pixelRatio);
    canvas.height = Math.round(height * pixelRatio);
    ctx.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);

    if (firstSize) {
      ship.x = width * 0.19;
      ship.y = height * (mode === "play" ? 0.46 : 0.78);
      aim.x = width * 0.45;
      aim.y = height * 0.23;
      const count = clamp(Math.round(width / 160), 4, 11);
      for (let i = 0; i < count; i++) spawn(random(0.06, 0.63) * height);
    } else {
      for (const object of [ship, aim, ...bolts, ...sparks, ...enemies]) {
        object.x *= scaleX;
        object.y *= scaleY;
      }
      for (const enemy of enemies) enemy.centerX *= scaleX;
    }

    stars.length = 0;
    const starCount = clamp(Math.round(width * height / 7600), 45, 210);
    for (let i = 0; i < starCount; i++) {
      stars.push({ x: random(0, width), y: random(0, height), depth: random(0.2, 1) });
    }

    draw();
  }

  function burst(enemy: Enemy) {
    const palette = enemy.kind === "alien"
      ? ["#e4cbff", "#ae78f2", "#75ffc4"]
      : ["#d8e6c7", "#7e9783", "#52e49b"];
    for (let i = 0; i < 18; i++) {
      const direction = random(0, TAU);
      const speed = random(24, 142);
      const life = random(0.24, 0.68);
      sparks.push({
        x: enemy.x,
        y: enemy.y,
        vx: Math.cos(direction) * speed,
        vy: Math.sin(direction) * speed,
        life,
        duration: life,
        radius: random(1, 3),
        color: palette[i % palette.length],
      });
    }
  }

  function fire() {
    const forwardX = Math.cos(angle);
    const forwardY = Math.sin(angle);
    for (const side of [-1, 1]) {
      bolts.push({
        x: ship.x + forwardX * 17 - forwardY * side * 8,
        y: ship.y + forwardY * 17 + forwardX * side * 8,
        vx: forwardX * 720,
        vy: forwardY * 720,
        life: Math.hypot(width, height) / 720 + 0.1,
      });
    }
    cooldown = 0.15;
  }

  function update(dt: number) {
    time += dt;
    cooldown = Math.max(0, cooldown - dt);
    spawnTimer -= dt;

    if (spawnTimer <= 0 && enemies.length < clamp(width / 130, 5, 14)) {
      spawn(-28);
      spawnTimer = random(0.65, 1.45);
    }

    for (const star of stars) {
      star.y += (3 + star.depth * 13) * dt;
      if (star.y > height) star.y = 0;
    }

    for (let i = enemies.length - 1; i >= 0; i--) {
      const enemy = enemies[i];
      enemy.y += enemy.speed * dt;
      enemy.x = clamp(
        enemy.centerX + Math.sin(time * 1.15 + enemy.phase) * enemy.amplitude,
        enemy.radius,
        Math.max(enemy.radius, width - enemy.radius),
      );
      enemy.angle += enemy.spin * dt;
      if (enemy.y > height + enemy.radius) enemies.splice(i, 1);
    }

    if (mode === "auto") {
      const desiredX = width * (0.5 + 0.36 * Math.sin(time * 0.31 - 1));
      const desiredY = height * (0.77 + 0.08 * Math.sin(time * 0.53));
      const follow = 1 - Math.exp(-2.5 * dt);
      ship.x += (desiredX - ship.x) * follow;
      ship.y += (desiredY - ship.y) * follow;

      let target: Enemy | undefined;
      let bestDistance = Infinity;
      for (const enemy of enemies) {
        const distance = Math.hypot(enemy.x - ship.x, enemy.y - ship.y);
        if (enemy.y < ship.y - 35 && distance < bestDistance) {
          bestDistance = distance;
          target = enemy;
        }
      }

      if (target) {
        const travelTime = bestDistance / 720;
        aim.x = target.centerX + Math.sin((time + travelTime) * 1.15 + target.phase) * target.amplitude;
        aim.y = target.y + target.speed * travelTime;
      } else {
        aim.x = ship.x;
        aim.y = ship.y - 100;
      }

      const desiredAngle = Math.atan2(aim.y - ship.y, aim.x - ship.x);
      const delta = Math.atan2(Math.sin(desiredAngle - angle), Math.cos(desiredAngle - angle));
      angle += delta * (1 - Math.exp(-10 * dt));
      if (target && cooldown === 0 && Math.abs(delta) < 0.14) fire();
    } else {
      const anchorX = clamp(aim.x * 0.58 + width * 0.21, 30, Math.max(30, width - 30));
      ship.x += (anchorX - ship.x) * (1 - Math.exp(-2 * dt));
      angle = Math.atan2(aim.y - ship.y, aim.x - ship.x);
      if (activePointer !== null && cooldown === 0) fire();
    }

    for (let i = bolts.length - 1; i >= 0; i--) {
      const bolt = bolts[i];
      const oldX = bolt.x;
      const oldY = bolt.y;
      const dx = bolt.vx * dt;
      const dy = bolt.vy * dt;
      bolt.x += dx;
      bolt.y += dy;
      bolt.life -= dt;

      // Test the entire traveled segment so a fast bolt can hit a small target.
      const lengthSquared = dx * dx + dy * dy;
      const hit = enemies.findIndex((enemy) => {
        const fraction = lengthSquared
          ? clamp(((enemy.x - oldX) * dx + (enemy.y - oldY) * dy) / lengthSquared, 0, 1)
          : 0;
        return Math.hypot(oldX + dx * fraction - enemy.x, oldY + dy * fraction - enemy.y) < enemy.radius;
      });

      if (hit >= 0) {
        burst(enemies[hit]);
        enemies.splice(hit, 1);
        bolts.splice(i, 1);
      } else if (
        bolt.life <= 0 || bolt.x < -20 || bolt.x > width + 20 ||
        bolt.y < -20 || bolt.y > height + 20
      ) {
        bolts.splice(i, 1);
      }
    }

    for (let i = sparks.length - 1; i >= 0; i--) {
      const spark = sparks[i];
      spark.x += spark.vx * dt;
      spark.y += spark.vy * dt;
      spark.vy += 42 * dt;
      spark.life -= dt;
      if (spark.life <= 0) sparks.splice(i, 1);
    }
  }

  function draw() {
    ctx.clearRect(0, 0, width, height);
    for (const star of stars) {
      ctx.fillStyle = `rgba(184, 248, 218, ${0.18 + star.depth * 0.56})`;
      ctx.fillRect(star.x, star.y, 0.4 + star.depth, 0.6 + star.depth * 1.5);
    }

    for (const enemy of enemies) {
      if (enemy.kind === "alien") drawAlien(ctx, enemy);
      else drawRock(ctx, enemy);
    }

    ctx.save();
    ctx.lineCap = "round";
    ctx.shadowColor = "#00f59b";
    ctx.shadowBlur = 7;
    for (const bolt of bolts) {
      ctx.beginPath();
      ctx.moveTo(bolt.x - bolt.vx * 0.019, bolt.y - bolt.vy * 0.019);
      ctx.lineTo(bolt.x, bolt.y);
      ctx.lineWidth = 3;
      ctx.strokeStyle = "#22e899";
      ctx.stroke();
      ctx.lineWidth = 1.15;
      ctx.strokeStyle = "#e7fff7";
      ctx.stroke();
    }
    ctx.restore();

    for (const spark of sparks) {
      ctx.globalAlpha = spark.life / spark.duration;
      ctx.fillStyle = spark.color;
      ctx.beginPath();
      ctx.arc(spark.x, spark.y, spark.radius, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    drawShip(ctx, ship, angle, time);
  }

  function frame(now: number) {
    if (Math.min(window.devicePixelRatio || 1, 3) !== pixelRatio) resize();
    const dt = previousTime ? Math.min((now - previousTime) / 1000, 0.04) : 0;
    previousTime = now;
    update(dt);
    draw();
    animation = requestAnimationFrame(frame);
  }

  function release() {
    const pointer = activePointer;
    activePointer = null;
    if (pointer !== null && canvas.hasPointerCapture(pointer)) {
      canvas.releasePointerCapture(pointer);
    }
  }

  function syncVisibility() {
    cancelAnimationFrame(animation);
    previousTime = 0;
    release();
    if (!document.hidden && mode !== "dim") animation = requestAnimationFrame(frame);
  }

  function move(event: PointerEvent) {
    if (!event.isPrimary || (activePointer !== null && activePointer !== event.pointerId)) return;
    const bounds = canvas.getBoundingClientRect();
    aim.x = event.clientX - bounds.left;
    aim.y = event.clientY - bounds.top;
  }

  function press(event: PointerEvent) {
    if (!event.isPrimary || event.button !== 0 || activePointer !== null) return;
    move(event);
    activePointer = event.pointerId;
    canvas.setPointerCapture(event.pointerId);
    angle = Math.atan2(aim.y - ship.y, aim.x - ship.x);
    if (cooldown === 0) fire();
  }

  function end(event: PointerEvent) {
    if (event.pointerId === activePointer) release();
  }

  resize();
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  window.addEventListener("resize", resize);
  document.addEventListener("visibilitychange", syncVisibility);
  if (mode === "play") {
    canvas.addEventListener("pointermove", move);
    canvas.addEventListener("pointerdown", press);
    canvas.addEventListener("pointerup", end);
    canvas.addEventListener("pointercancel", end);
    canvas.addEventListener("lostpointercapture", end);
    window.addEventListener("blur", release);
  }
  syncVisibility();

  return () => {
    cancelAnimationFrame(animation);
    observer.disconnect();
    release();
    window.removeEventListener("resize", resize);
    window.removeEventListener("blur", release);
    document.removeEventListener("visibilitychange", syncVisibility);
    canvas.removeEventListener("pointermove", move);
    canvas.removeEventListener("pointerdown", press);
    canvas.removeEventListener("pointerup", end);
    canvas.removeEventListener("pointercancel", end);
    canvas.removeEventListener("lostpointercapture", end);
  };
}

export default function SpaceBackground({ mode }: { mode: BackgroundMode }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (canvas && ctx) return startScene(canvas, ctx, mode);
  }, [mode]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={`fixed inset-0 z-0 h-full w-full transition-opacity duration-300 ${
        mode === "play"
          ? "pointer-events-auto touch-none cursor-crosshair opacity-100"
          : mode === "dim"
            ? "pointer-events-none opacity-20"
            : "pointer-events-none opacity-80"
      }`}
    />
  );
}