// CPU drawing path for WebViews without WebGL 2. Same Rust poses and collisions.
import { Vector3, Quaternion } from "./vendor/three.core.min.js";
const colors = [
  "#ff5523",
  "#ffd123",
  "#95f31c",
  "#ff3569",
  "#ffbc08",
  "#a954ff",
  "#9bfa25",
  "#ff5427",
  "#ff3488",
  "#ffdf15",
];
export function project(canvas) {
  const c = canvas.getContext("2d"),
    pi = Math.PI;
  const sy = Math.sin(0.354),
    cy = Math.cos(0.354),
    scale = 101.6;
  c.scale(canvas.width / 1016, canvas.height / 470);
  c.lineCap = "round";
  c.lineJoin = "round";
  const screen = ({ x, y, z }) => [508 + x * scale, 235 + ((2.16 - y) * cy + z * sy) * scale];
  function line(points, width, color, dy = 0) {
    c.beginPath();
    for (const [x, y] of points) c.lineTo(x, y + dy);
    c.lineWidth = width;
    c.strokeStyle = color;
    c.stroke();
  }
  function disc(x, y, r, color) {
    c.beginPath();
    c.ellipse(x, y, r, r * sy, 0, 0, pi * 2);
    c.fillStyle = color;
    c.fill();
  }
  const circle = Array.from(
    { length: 73 },
    (_, i) => new Vector3(0.346 * Math.sin((i * pi) / 36), 0, 0.346 * Math.cos((i * pi) / 36)),
  );
  function ring(r, i, front) {
    const q = new Quaternion().fromArray(r, 3);
    const verts = circle.map((v) =>
      v
        .clone()
        .applyQuaternion(q)
        .add(new Vector3(...r)),
    );
    const parts = [];
    let cur = null;
    for (let j = 1; j < verts.length; j++) {
      if (verts[j - 1].z + verts[j].z > 0 !== front) {
        cur = null;
        continue;
      }
      if (!cur) {
        cur = [screen(verts[j - 1])];
        parts.push(cur);
      }
      cur.push(screen(verts[j]));
    }
    for (const path of parts) {
      line(path, 12.5, "#023155a0", 2.5);
      line(path, 12.5, colors[i]);
      line(path, 4, "#450b3744", 4);
      line(path, 2.1, "#fffbc6ad", -3.8);
    }
  }
  return (f) => {
    c.clearRect(0, 0, 1016, 470);
    for (const s of [-1, 1]) {
      const x = 508 + s * 149.35,
        j = 508 + s * 299.72;
      const pts = [
        [508, 408],
        [j, 448],
        [508 + s * 508, 406],
      ];
      line(pts, 36, "#25dbe987");
      line(pts, 2, "#baffff", 17);
      line(pts, 2, "#baffff", -17);
      disc(j, 448, 42, "#066698");
      disc(j, 442, 37, "#11cce8");
      disc(j, 436, 33, "#fffbce");
      disc(j, 434, 26, "#055073");
      disc(x, 355, 48, "#00497e");
      disc(x, 351, 48, "#ff711d");
      disc(x, 345, 47, "#fffae3");
    }
    f.rings.forEach((r, i) => ring(r, i, false));
    for (const s of [-1, 1]) {
      const x = 508 + s * 149.35,
        grad = c.createLinearGradient(x - 7, 0, x + 7, 0);
      ["#bc5404", "#fffbbc", "#ffcc23", "#de6308"].forEach((co, i) => grad.addColorStop(i / 3, co));
      line(
        [
          [x, 344],
          [x, 212],
        ],
        14,
        grad,
      );
      line(
        [
          [x - 5, 214],
          [x + 5, 214],
        ],
        4,
        "#ff7620",
      );
    }
    f.rings.forEach((r, i) => ring(r, i, true));
  };
}
