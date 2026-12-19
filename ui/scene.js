import * as T from "./vendor/three.module.min.js";

const PI = Math.PI,
  W = 1016,
  H = 470,
  camY = 2.16,
  angle = 0.354;
const palette = [
  0xff5523, 0xffd123, 0x95f31c, 0xff3569, 0xffbc08, 0xa954ff, 0x9bfa25, 0xff5427, 0xff3488,
  0xffdf15,
];
const xy = ([x, y, z]) => [
  W / 2 + (x * W) / 10,
  H / 2 - (((y - camY) * Math.cos(angle) - z * Math.sin(angle)) * W) / 10,
];

// View space plastic with a long studio light, a side highlight, tinted
// shadow and a thin band of reflected light from the floor of the tank.
const centers = Array.from({ length: 10 }, () => new T.Vector3());
const axes = Array.from({ length: 10 }, () => new T.Vector3());
function plastic(hex, gloss = 1, id = -1) {
  const tint = new T.Vector3(hex >> 16, (hex >> 8) & 255, hex & 255).divideScalar(255);
  return new T.ShaderMaterial({
    uniforms: {
      centers: { value: centers },
      axes: { value: axes },
      id: { value: id },
      tint: { value: tint },
      gloss: { value: gloss },
      clock: { value: 0 },
    },
    vertexShader: `
      varying vec3 N; varying vec3 P; varying vec3 wp;
      void main(){
        N=normalMatrix*normal; wp=(modelMatrix*vec4(position,1.)).xyz;
        vec4 pos=modelViewMatrix*vec4(position,1.);
        P=pos.xyz;
        gl_Position=projectionMatrix*pos;
      }`,
    fragmentShader: `
      varying vec3 N; varying vec3 P; varying vec3 wp;
      uniform vec3 centers[10]; uniform vec3 axes[10]; uniform int id;
      uniform vec3 tint;uniform float gloss,clock;
      void main(){
        vec3 n=normalize(N);
        float key=dot(n,normalize(vec3(-.42,.78,.47)));
        float fill=.5+.5*key;
        float f=pow(1.-max(n.z,0.),2.);
        float glint=.5+.5*sin(P.x*7.+P.y*9.+sin(P.y*6.+clock)+clock*1.8);
        vec3 rgb=mix(tint*tint*vec3(.61,.52,.56)+vec3(.007,.012,.065),tint*1.075,smoothstep(.0,.84,fill));
        rgb+=.078*max(n.y,0.)+vec3(.015,.088,.09)*pow(max(-n.y,0.),4.);
        rgb*=.96+.08*glint;
        rgb+=f*vec3(.09,.16,.2);
        rgb+=gloss*vec3(1.,.98,.86)*(
          .83*pow(max(0.,dot(n,normalize(vec3(-.29,.58,.76)))),30.)+
          .46*pow(max(0.,dot(n,normalize(vec3(.82,.28,.44)))),46.)+
          .46*exp(-120.*pow(abs(n.y-.68),2.))*(.65+.35*n.z)+
          .24*exp(-240.*pow(abs(n.x+.61),2.))*smoothstep(-.35,.25,n.y)+
          .24*exp(-160.*pow(abs(n.y+.74),2.)));
        rgb*=.84+.16*smoothstep(.0,.26,n.z);
        // Distance to nearby torus tubes gives a soft contact shadow
        // when a ring lands on a plinth, touches a post or forms a stack.
        float shade=1.;
        for (int i=0;i<10;++i) {
          if(i==id) continue;
          vec3 d=wp-centers[i];
          float sq=dot(d,d);
          if(sq>.39)continue;
          float y=dot(d,axes[i]);
          float radial=sqrt(max(0.,sq-y*y))-.346;
          float gap=sqrt(y*y+radial*radial)-.062;
          shade*=.65+.35*smoothstep(0.,.135,gap);
        }
        vec2 post=vec2(abs(wp.x)-1.47,wp.z);
        if(id>=0 && wp.y<2.46){
          float dx=length(post);
          shade*=.70+.30*smoothstep(.065,.155,dx);
          if(dx<.47)shade*=.70+.30*smoothstep(0.,.085,abs(wp.y-.955)-.065);
        }
        if(id<0 && wp.y>1.014 && wp.y<1.032){
          shade*=.58+.42*smoothstep(.06,.23,length(post));
        }
        gl_FragColor=vec4(min(rgb,vec3(1.08))*shade,1.);
      }`,
  });
}

function water() {
  const map = new T.TextureLoader().load("./reef.png");
  map.minFilter = T.LinearFilter;
  return new T.ShaderMaterial({
    depthWrite: false,
    depthTest: false,
    uniforms: { image: { value: map }, clock: { value: 0 }, flow: { value: new T.Vector2() } },
    vertexShader: `varying vec2 v;
      void main(){v=uv;gl_Position=vec4(position.xy,0.999,1.);}`,
    fragmentShader: `
      uniform sampler2D image;
      uniform float clock;
      uniform vec2 flow;
      varying vec2 v;
      void main(){
        float t=clock;
        vec2 p=v;
        vec2 jets=vec2(.205+.115*p.y,.795-.115*p.y)+.005*sin(21.*p.y-t*4.3);
        vec2 dist=(vec2(p.x)-jets)/(0.052+.06*p.y);
        float power=dot(flow,exp(-dist*dist*1.5))*(1.-p.y);
        float surface=smoothstep(.75,1.,p.y);
        float w=sin(p.y*47.-t*1.45+sin(p.x*30.+t))+sin(p.x*52.+p.y*33.+t*1.41);
        vec2 ripple=vec2(w,cos(p.x*43.+p.y*28.+t*1.43));
        p+=ripple*(.00068+.0025*surface);
        p+=vec2(sin(p.y*130.-t*23.),cos((p.x+p.y)*97.-t*10.))*.0036*power;
        vec3 color=texture2D(image,p).rgb;
        float x=p.x+p.y*.19;
        float beam=.5+.23*sin(48.*x+t*.31)+.16*cos(74.*x-t*.33)+.1*sin(103.*x+t*.69);
        color+=vec3(.08,.12,.10)*pow(beam,3.)*smoothstep(.2,.98,p.y);
        float froth=.60+.19*sin(72.*x+t*3.+sin(p.y*32.-t*4.))+.21*cos(p.y*64.+p.x*46.-t*13.);
        color+=vec3(.086,.15,.135)*power*froth;
        float edge=smoothstep(.36,.51,abs(v.x-.5));
        color*=1.-.12*edge;
        gl_FragColor=vec4(color,1.);
      }`,
  });
}

export function buildScene(canvas) {
  const renderer = new T.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: true,
    powerPreference: "low-power",
  });
  const scene = new T.Scene(),
    h = (5 * H) / W;
  const camera = new T.OrthographicCamera(-5, 5, h, -h, 0.1, 60);
  camera.position.set(0, camY + 16 * Math.sin(angle), 16 * Math.cos(angle));
  camera.lookAt(0, camY, 0);
  const materials = new Map();
  function paint(value) {
    if (typeof value !== "number") return value;
    if (!materials.has(value)) materials.set(value, plastic(value));
    return materials.get(value);
  }
  function mesh(geo, material, x, y, z = 0) {
    const m = new T.Mesh(geo, paint(material));
    m.position.set(x, y, z);
    scene.add(m);
    return m;
  }
  const backdrop = mesh(new T.PlaneGeometry(2, 2), water(), 0, 0);
  backdrop.frustumCulled = false;
  backdrop.renderOrder = -10;
  const cyl = (x, y, rt, rb, height, color) =>
    mesh(new T.CylinderGeometry(rt, rb, height, 56), color, x, y);
  const tor = (x, y, r, d, color) => {
    let m = mesh(new T.TorusGeometry(r, d, 18, 72), color, x, y);
    m.rotation.x = -PI / 2;
    return m;
  };
  const ivory = plastic(0xe6dbc0, 0.25),
    orange = 0xff6c17,
    ocean = 0x008baf,
    gold = 0xffbd1b,
    light = 0x7afcfb;
  const rails = new T.MeshBasicMaterial({
    color: 0x18cfeb,
    opacity: 0.55,
    transparent: true,
    depthWrite: false,
  });
  const edge = new T.MeshBasicMaterial({
    color: 0xb8ffff,
    opacity: 0.84,
    transparent: true,
    depthWrite: false,
  });
  for (const s of [-1, 1]) {
    // The projected slope of the acrylic floor matches the physical colliders.
    for (const [a, ya, b, yb] of [
      [0, 0.42, 2.95, 0],
      [2.95, 0, 5, 0.44],
    ]) {
      const len = Math.hypot(b - a, yb - ya),
        x = ((a + b) * s) / 2,
        y = (ya + yb) / 2,
        rot = s * Math.atan2(yb - ya, b - a);
      const slab = mesh(new T.BoxGeometry(len, 0.095, 1), rails, x, y - 0.05);
      slab.rotation.z = rot;
      for (const z of [-0.48, 0.48]) {
        const line = mesh(new T.BoxGeometry(len, 0.018, 0.014), edge, x, y, z);
        line.rotation.z = rot;
      }
    }
    const x = 1.47 * s,
      j = 2.95 * s;
    // Mushroom-topped plastic pegs and ridged plinths.
    cyl(x, 0.921, 0.46, 0.432, 0.092, ocean);
    tor(x, 0.93, 0.434, 0.039, 0x014e7a);
    cyl(x, 0.974, 0.45, 0.47, 0.091, ivory);
    tor(x, 0.978, 0.444, 0.032, orange);
    tor(x, 1.016, 0.39, 0.011, 0xffd369);
    cyl(x, 1.7, 0.065, 0.065, 1.39, 0xffcf3f);
    tor(x, 1.036, 0.082, 0.022, gold);
    mesh(new T.SphereGeometry(0.066, 32, 20), 0xffcf3f, x, 2.395);
    cyl(x, 2.371, 0.067, 0.067, 0.052, orange);
    // Two recessed turquoise jet openings.
    cyl(j, -0.055, 0.397, 0.453, 0.167, 0x006387);
    tor(j, 0.002, 0.392, 0.033, light);
    cyl(j, 0.059, 0.302, 0.374, 0.099, 0x149eb1);
    tor(j, 0.091, 0.3, 0.04, ivory);
    cyl(j, 0.108, 0.267, 0.267, 0.009, new T.MeshBasicMaterial({ color: 0x006489 }));
    tor(j, 0.113, 0.216, 0.014, 0x00cbef);
    cyl(j, 0.114, 0.197, 0.197, 0.004, new T.MeshBasicMaterial({ color: 0x003f64 }));
  }
  const geo = new T.TorusGeometry(0.346, 0.062, 24, 84);
  geo.rotateX(-PI / 2);
  const rings = palette.map((color, i) => {
    const material = plastic(color, 0.94, i);
    materials.set("hoop" + i, material);
    return mesh(geo, material, 0, 0);
  });
  function resize() {
    const ratio = Math.min(
      2,
      Math.max(1, (canvas.getBoundingClientRect().width / W) * devicePixelRatio),
    );
    renderer.setSize(Math.round(W * ratio), Math.round(H * ratio), false);
  }
  resize();
  window.addEventListener("resize", resize);
  return (f, clock) => {
    f.rings.forEach((r, i) => {
      const m = rings[i];
      m.position.fromArray(r);
      m.quaternion.fromArray(r, 3);
      centers[i].copy(m.position);
      axes[i].set(0, 1, 0).applyQuaternion(m.quaternion);
    });
    for (const m of materials.values()) m.uniforms.clock.value = clock;
    backdrop.material.uniforms.clock.value = clock;
    backdrop.material.uniforms.flow.value.fromArray(f.pressure);
    renderer.render(scene, camera);
  };
}

// Bubbles are a translucent layer in front of the rigid bodies.
export function buildBubbles(canvas) {
  const ctx = canvas.getContext("2d");
  const sprite = document.createElement("canvas");
  sprite.width = sprite.height = 64;
  const g = sprite.getContext("2d"),
    tau = PI * 2;
  const fill = g.createRadialGradient(32, 32, 2, 32, 32, 30);
  for (const [t, c] of [
    [0, "#d3ffff12"],
    [0.6, "#ddffff17"],
    [0.84, "#035da97d"],
    [0.91, "#bfffff8c"],
    [0.98, "#faffffe6"],
    [1, "#aaffff4f"],
  ])
    fill.addColorStop(t, c);
  g.fillStyle = fill;
  g.arc(32, 32, 30, 0, tau);
  g.fill();
  g.strokeStyle = "white";
  g.lineWidth = 5;
  g.lineCap = "round";
  g.beginPath();
  g.arc(32, 32, 21, 3.62, 4.5);
  g.stroke();
  g.lineWidth = 3;
  g.beginPath();
  g.arc(32, 32, 23, 0.6, 1.2);
  g.stroke();
  ctx.scale(canvas.width / W, canvas.height / H);
  const random = Math.random;
  const pool = [],
    credit = [0, 0],
    stars = [];
  function bubble(x, y, side, power) {
    let r = 1 + random() ** 2 * (side ? 8 : 6);
    pool.push({
      x,
      y,
      r,
      side,
      speed: side ? power * (230 + random() * 375) : 14 + r * 6,
      drift: side ? (random() - 0.5) * 180 : 0,
      phase: random() * 7,
      age: 0,
      opacity: random() * 0.38 + 0.48,
    });
  }
  for (let n = 0; n < 38; n++) bubble(random() * W, random() * H, 0, 0);
  const dust = Array.from({ length: 95 }, () => [
    random() * W,
    random() * H,
    random() * 1.5,
    random() * 10,
  ]);
  return {
    pop(r) {
      const [x, y] = xy(r);
      for (let i = 0; i < 12; i++) stars.push({ x, y, d: (i * tau) / 12, t: 0 });
    },
    clear() {
      pool.splice(0, pool.length);
      stars.length = 0;
      credit.fill(0);
    },
    draw(f, t, dt) {
      ctx.clearRect(0, 0, W, H);
      ctx.fillStyle = "#cefffc";
      for (const d of dust) {
        ctx.globalAlpha = 0.32 + 0.21 * Math.sin(t * 2 + d[3]);
        d[1] -= dt * (3 + d[2] * 4);
        if (d[1] < 0) d[1] = H;
        ctx.beginPath();
        ctx.arc(d[0] + Math.sin(t * 0.9 + d[3]) * 5, d[1], d[2], 0, tau);
        ctx.fill();
      }
      if (random() < dt * 3.3 && pool.length < 160) bubble(random() * W, H + 6, 0, 0);
      // Crests travel away from each nozzle while the pump has pressure.
      for (let i = 0; i < 2; i++) {
        const s = i * 2 - 1,
          p = f.pressure[i],
          x = W / 2 + W * 0.295 * s,
          y = H - 38;
        if (p < 0.02) continue;
        credit[i] += dt * 92 * p;
        while (credit[i] >= 1) {
          credit[i]--;
          bubble(x + (random() - 0.5) * 35, y, s, p);
        }
        ctx.save();
        ctx.translate(x, y);
        // Diffuse, curling filaments break up the margins of each jet.
        ctx.transform(1, 0, s * 0.235, 1, 0, 0);
        const plume = ctx.createRadialGradient(0, 0, 3, 0, 0, 55);
        plume.addColorStop(0, "#dfffffbe");
        plume.addColorStop(0.44, "#bcffff57");
        plume.addColorStop(1, "#aeffff00");
        ctx.save();
        ctx.scale(1, 3.5);
        ctx.fillStyle = plume;
        ctx.globalAlpha = Math.min(0.86, p);
        ctx.fillRect(-55, -55, 110, 57);
        ctx.restore();
        const fade = ctx.createLinearGradient(0, 0, 0, -205);
        fade.addColorStop(0, "#deffffa4");
        fade.addColorStop(1, "#afffff00");
        ctx.strokeStyle = fade;
        for (let k = -4; k <= 4; k++) {
          ctx.lineWidth = 1.6 + Math.cos(k * 5 + t * 11);
          ctx.globalAlpha = 0.34 * p;
          ctx.beginPath();
          for (let y = 0; y <= 210; y += 4) {
            const u = y / 210;
            ctx.lineTo(
              k * (4 + u * 10) +
                Math.sin(y * 0.082 - 7 * t + k) * 10 * u +
                Math.sin(y * 0.2 - 11 * t + k) * u * 2,
              -y,
            );
          }
          ctx.stroke();
        }
        ctx.strokeStyle = "#efffff";
        ctx.lineWidth = 1.6;
        for (let j = 0; j < 3; j++) {
          const a = (j / 3 + t * 2.55) % 1;
          ctx.globalAlpha = 0.66 * p * (1 - a);
          ctx.beginPath();
          ctx.ellipse(0, -a * 95, 19 + 29 * a, 5 + 8 * a, 0, 0, tau);
          ctx.stroke();
        }
        ctx.restore();
      }
      for (let i = pool.length - 1; i >= 0; i--) {
        const b = pool[i];
        b.age += dt;
        if (b.side) {
          b.speed += (72 - b.speed) * dt * 1.65;
          b.x += (b.drift - b.side * b.speed * 0.225) * dt;
          b.drift *= Math.exp(-dt * 1.6);
        }
        b.y -= dt * b.speed;
        const x = b.x + Math.sin(b.phase + b.age * 4) * 6,
          big = b.r * 2;
        const fade = b.side ? Math.max(0, 1 - b.age * 0.61) : 1;
        if (b.y < -big || !fade) {
          pool.splice(i, 1);
          continue;
        }
        ctx.globalAlpha = b.opacity * fade;
        ctx.drawImage(sprite, x - b.r, b.y - b.r, big, big);
      }
      for (let i = stars.length - 1; i >= 0; i--) {
        const a = stars[i];
        a.t += dt * 1.65;
        if (a.t > 1) {
          stars.splice(i, 1);
          continue;
        }
        const d = 36 + a.t * 48;
        ctx.save();
        ctx.translate(a.x + d * Math.sin(a.d), a.y + d * 0.7 * Math.cos(a.d) - a.t * 22);
        ctx.globalAlpha = 1 - a.t;
        ctx.fillStyle = "#fffba0";
        ctx.rotate(a.t * 2);
        ctx.beginPath();
        for (let j = 0; j <= 8; j++) {
          let r = (j % 2 ? 1.9 : 8) * (1 - a.t * 0.6);
          ctx.lineTo(Math.cos((j * PI) / 4) * r, Math.sin((j * PI) / 4) * r);
        }
        ctx.fill();
        ctx.restore();
      }
      ctx.globalAlpha = 1;
    },
  };
}
