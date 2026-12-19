//! Rigid bodies and the water model. World Y points up, +Z is towards the glass.
//! Distances are expressed in toy-scale units (10 across the window).
use rapier3d::prelude::*;
use serde::Serialize;
use std::f32::consts::TAU;

const HZ: f32 = 120.;
const DT: f32 = 1. / HZ;
const MAJOR: f32 = 0.346;
const TUBE: f32 = 0.062;
const SHAFT: f32 = 0.065;
const PEG: f32 = 1.47;
const JET: f32 = 2.95;
const BASE: f32 = 1.02;
const TIP: f32 = 2.46;
const COUNT: usize = 10;
const GRAVITY: f32 = 36.;
const BUOYANCY: f32 = 31.5;

// x, y, z, pitch, bank. The toy opens suspended in mid-splash.
const INITIAL: [[f32; 5]; COUNT] = [
    [-3.22, 2.76, 0.0, 0.32, -0.43],
    [-2.87, 0.63, 0.04, 0.14, 0.12],
    [-2.19, 1.76, 0.00, 0.06, 0.55],
    [-1.36, 3.40, -0.02, 0.17, 0.26],
    [-0.28, 2.16, -0.03, 0.45, -0.81],
    [0.33, 0.86, 0.01, 0.11, 0.22],
    [0.86, 3.20, 0.04, 0.26, -0.4],
    [2.38, 2.03, 0.01, 0.10, -0.54],
    [2.13, 0.62, 0., 0.29, 0.12],
    [3.40, 1.15, -0.02, 0.3, 0.53],
];

#[derive(Serialize)]
pub struct Frame {
    // Position, xyzw unit quaternion and the peg currently through each hole.
    rings: [[f32; 8]; COUNT],
    pressure: [f32; 2],
    score: u8,
    seconds: f32,
    won: bool,
}

pub struct Tank {
    pipeline: PhysicsPipeline,
    parameters: IntegrationParameters,
    islands: IslandManager,
    broad: BroadPhaseMultiSap,
    narrow: NarrowPhase,
    bodies: RigidBodySet,
    shapes: ColliderSet,
    joints: ImpulseJointSet,
    links: MultibodyJointSet,
    ccd: CCDSolver,
    rings: [RigidBodyHandle; COUNT],
    pump: [f32; 2],
    burst: [f32; 2],
    carry: f32,
    tick: u32,
    started: bool,
    complete: u32,
}

fn ring_shape() -> SharedShape {
    // An actual open torus. Each straight section ends in a hemisphere,
    // so the peg and other hoops can slide across the seams.
    let pt = |i: usize| {
        let (s, c) = (i as f32 * TAU / 20.).sin_cos();
        point![MAJOR * c, 0., MAJOR * s]
    };
    SharedShape::compound(
        (0..20)
            .map(|i| {
                (
                    Isometry::identity(),
                    SharedShape::capsule(pt(i), pt(i + 1), TUBE),
                )
            })
            .collect(),
    )
}

impl Tank {
    pub fn new() -> Self {
        let mut shapes = ColliderSet::new();
        let mut bodies = RigidBodySet::new();
        let mut fixed = |shape: ColliderBuilder| {
            shapes.insert(shape.friction(0.13).restitution(0.25).build());
        };
        fixed(ColliderBuilder::cuboid(5.5, 0.1, 0.6).translation(vector![0., 4.42, 0.]));
        for s in [-1., 1.] {
            fixed(ColliderBuilder::cuboid(0.1, 2.5, 0.6).translation(vector![s * 4.97, 2., 0.]));
            fixed(ColliderBuilder::cuboid(5., 2.5, 0.1).translation(vector![0., 2., s * 0.59]));
            // Shallow sloped bottom panels return sunk rings to either intake.
            for (from, y0, to, y1) in [(0., 0.42, JET, 0.), (JET, 0., 5., 0.44)] {
                let angle = ((y1 - y0) / (to - from)).atan() * s;
                fixed(
                    ColliderBuilder::cuboid((to - from) * 0.5 / angle.cos() + 0.01, 0.12, 0.55)
                        .rotation(vector![0., 0., angle])
                        .translation(vector![
                            s * (from + to) * 0.5,
                            (y0 + y1) * 0.5 - 0.12 / angle.cos(),
                            0.
                        ]),
                );
            }
            fixed(ColliderBuilder::cylinder(0.066, 0.47).translation(vector![
                s * PEG,
                BASE - 0.066,
                0.
            ]));
            fixed(
                ColliderBuilder::capsule_y((TIP - BASE - SHAFT) * 0.5, SHAFT).translation(vector![
                    s * PEG,
                    (TIP + BASE - SHAFT) * 0.5,
                    0.
                ]),
            );
        }
        let torus = ring_shape();
        let rings = INITIAL.map(|[x, y, z, pitch, bank]| {
            let body = RigidBodyBuilder::dynamic()
                .position(Isometry::from_parts(
                    Translation::new(x, y, z),
                    Rotation::from_euler_angles(pitch, 0., bank),
                ))
                .can_sleep(false)
                .ccd_enabled(true)
                .build();
            let handle = bodies.insert(body);
            let shape = ColliderBuilder::new(torus.clone())
                .friction(0.21)
                .restitution(0.27)
                .density(1.)
                .build();
            shapes.insert_with_parent(shape, handle, &mut bodies);
            handle
        });
        Self {
            pipeline: PhysicsPipeline::new(),
            parameters: IntegrationParameters {
                dt: DT,
                max_ccd_substeps: 3,
                ..Default::default()
            },
            islands: IslandManager::new(),
            broad: BroadPhaseMultiSap::new(),
            narrow: NarrowPhase::new(),
            bodies,
            shapes,
            joints: ImpulseJointSet::new(),
            links: MultibodyJointSet::new(),
            ccd: CCDSolver::new(),
            rings,
            pump: [0.; 2],
            burst: [0.; 2],
            carry: 0.,
            tick: 0,
            started: false,
            complete: 0,
        }
    }

    fn peg_for(b: &RigidBody) -> i8 {
        // Intersect the actual peg axis with the hoop plane. Merely resting on
        // the tip, or overlapping the peg in the 2D projection, doesn't count.
        let p = b.translation();
        let n = b.rotation() * Vector::y();
        if n.y.abs() < 0.18 {
            return 0;
        }
        for side in [-1, 1] {
            let dx = PEG * side as f32 - p.x;
            let dy = (n.z * p.z - n.x * dx) / n.y;
            let y = p.y + dy;
            if (BASE..TIP - 0.035).contains(&y)
                && dx * dx + dy * dy + p.z * p.z < (MAJOR - TUBE).powi(2)
            {
                return side;
            }
        }
        0
    }

    pub fn frame(&self) -> Frame {
        let rings = self.rings.map(|h| {
            let body = &self.bodies[h];
            let p = body.translation();
            let q = body.rotation().quaternion();
            [
                p.x,
                p.y,
                p.z,
                q.i,
                q.j,
                q.k,
                q.w,
                Self::peg_for(body) as f32,
            ]
        });
        Frame {
            score: rings.iter().filter(|r| r[7] != 0.).count() as u8,
            rings,
            pressure: self.pump,
            seconds: self.tick as f32 * DT,
            won: self.complete >= 48,
        }
    }

    pub fn advance(&mut self, dt: f32, held: u8, taps: u8) -> Frame {
        if held | taps != 0 {
            self.started = true;
        }
        if self.started && self.complete < 48 {
            for i in 0..2 {
                if taps & (1 << i) != 0 {
                    self.burst[i] = 0.185;
                }
            }
            self.carry += dt.clamp(0., 0.10);
            while self.carry + 0.000001 >= DT && self.complete < 48 {
                self.carry -= DT;
                self.step(held);
            }
        }
        self.frame()
    }

    fn step(&mut self, held: u8) {
        self.tick += 1;
        for i in 0..2 {
            let target = if self.burst[i] > 0. {
                1.26
            } else if held & (1 << i) != 0 {
                0.90
            } else {
                0.
            };
            let k = if target > self.pump[i] { 0.21 } else { 0.039 };
            self.pump[i] += k * (target - self.pump[i]);
            self.burst[i] -= DT;
        }
        for (i, h) in self.rings.iter().enumerate() {
            let b = &mut self.bodies[*h];
            water_forces(b, self.pump, self.tick as f32 * DT, i);
        }
        self.pipeline.step(
            &vector![0., -GRAVITY, 0.],
            &self.parameters,
            &mut self.islands,
            &mut self.broad,
            &mut self.narrow,
            &mut self.bodies,
            &mut self.shapes,
            &mut self.joints,
            &mut self.links,
            &mut self.ccd,
            None,
            &(),
            &(),
        );
        if self
            .rings
            .iter()
            .all(|h| Self::peg_for(&self.bodies[*h]) != 0)
        {
            self.complete += 1;
        } else {
            self.complete = 0;
        }
    }
}

// Reduced-order flow field: expanding jets, inward flow at the surface,
// and a wider, slower return current near the sloping bed.
fn current(p: Vector<f32>, pump: [f32; 2], time: f32) -> Vector<f32> {
    let mut v = Vector::zeros();
    for (index, side) in [(0, -1.), (1, 1.)] {
        let power = pump[index];
        if power < 0.0005 {
            continue;
        }
        let x = side * p.x;
        let y = p.y.max(0.);
        let phase = time * 4.3 + side * 1.2 - y * 1.8;
        let center = JET - 0.235 * y + 0.095 * phase.sin();
        let d = x - center;
        let width = 0.64 + 0.075 * y;
        let jet = (-0.5 * (d / width).powi(2)).exp();
        let floor = (1. - y / 1.05).clamp(0., 1.);
        let crest = ((y - 2.5) * 0.85).clamp(0., 1.);
        let local = ((x + 1.35) * 0.64).clamp(0., 1.);
        let up = jet * (12.8 - 1.7 * y) * (1. - crest * 0.75);
        let intake = (JET - x).clamp(-1., 1.) * 4.8 * floor * local;
        let lateral = -jet * (1.5 + 0.32 * y + phase.sin() * 0.4) - crest * local * 1.2 + intake
            - jet * d * 3.0;
        v += power
            * vector![
                side * lateral,
                up - 0.68 * (1. - jet) * local * (1. - floor),
                (phase + p.x).cos() * 0.65 * jet
            ];
    }
    v
}

fn water_forces(b: &mut RigidBody, pump: [f32; 2], time: f32, index: usize) {
    let p = *b.translation();
    let v = *b.linvel();
    let w = *b.angvel();
    let n = b.rotation() * Vector::y();
    let mass = b.mass();
    let mut a = vector![0., BUOYANCY, -19. * p.z - 2. * v.z];
    let mut torque = Vector::zeros();
    let mut agitation = 0.;
    // Sample relative flow at six points on the rigid hoop. Off-centre
    // loading generates torque and the moving rim damps its own rotation.
    for k in 0..6 {
        let (s, c) = (k as f32 * TAU / 6.).sin_cos();
        let arm = b.rotation() * vector![c * MAJOR, 0., s * MAJOR];
        let flow = current(p + arm, pump, time);
        let rel = flow - v - w.cross(&arm);
        let drag = rel * ((3.45 + 0.58 * rel.norm()) / 6.);
        a += drag;
        agitation += flow.norm() / 6.;
        torque += arm.cross(&drag) * 0.29;
    }
    // Thin chamber limits depthwise circulation. A falling hoop develops a
    // righting moment from the broadside drag, plus a small unsteady flutter.
    let phase = time * 3.8 + index as f32 * 2.26;
    a.x += (phase * 0.54).sin() * 0.42 * v.y.abs().min(1.);
    let flutter = vector![phase.sin(), 0.1, (phase * 0.73).cos()];
    torque += n.cross(&Vector::y()) * n.y * (2.25 / (1. + 0.27 * agitation))
        + flutter * (agitation * 0.046 + 0.12 * v.y.abs().min(1.))
        - w * 0.18;
    b.reset_forces(false);
    b.reset_torques(false);
    b.add_force(a * mass, true);
    b.add_torque(torque * mass, true);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn idle_and_short_tap() {
        let mut t = Tank::new();
        assert_eq!(t.advance(1., 0, 0).seconds, 0.);
        t.advance(DT, 0, 1);
        for _ in 0..25 {
            t.step(0);
        }
        let f = t.frame();
        assert!(f.rings[1][1] > 1.25 && f.pressure[1] == 0.);
        assert!(f.rings[8][1] < 0.62);
    }

    #[test]
    fn requires_a_real_hole() {
        let mut t = Tank::new();
        let b = &mut t.bodies[t.rings[0]];
        b.set_position(Isometry::translation(-PEG, 1.3, 0.), true);
        assert_eq!(Tank::peg_for(b), -1);
        b.set_translation(vector![-PEG, 1.3, 0.32], true);
        assert_eq!(Tank::peg_for(b), 0);
        b.set_translation(vector![-PEG, TIP + 0.05, 0.], true);
        assert_eq!(Tank::peg_for(b), 0);
    }

    #[test]
    fn either_or_both_pumps() {
        for mask in 1..=3 {
            let mut t = Tank::new();
            let f = t.advance(0.1, mask, mask);
            assert_eq!(f.pressure[0] > 0., mask & 1 != 0);
            assert_eq!(f.pressure[1] > 0., mask & 2 != 0);
            assert_eq!(f.rings[1][1] > INITIAL[1][1], mask & 1 != 0);
            assert_eq!(f.rings[8][1] > INITIAL[8][1], mask & 2 != 0);
            for _ in 0..25 {
                t.advance(0.1, 0, 0);
            }
            assert!(t.pump.iter().all(|v| v.abs() < 0.001));
        }
    }

    #[test]
    fn fixed_step_is_independent_of_frame_rate() {
        let mut a = Tank::new();
        let mut b = Tank::new();
        for i in 0..60 {
            let edge = if i == 0 { 2 } else { 0 };
            a.advance(1. / 60., 2, edge);
            b.advance(DT, 2, edge);
            b.advance(DT, 2, 0);
        }
        assert_eq!(a.tick, 120);
        assert_eq!(a.frame().rings, b.frame().rings);
    }

    #[test]
    fn win_needs_all_ten_then_freezes() {
        let mut t = Tank::new();
        for (i, h) in t.rings.iter().enumerate() {
            let side = if i < 5 { -1. } else { 1. };
            t.bodies[*h].set_position(
                Isometry::translation(PEG * side, BASE + 0.07 + 0.13 * (i % 5) as f32, 0.),
                true,
            );
        }
        t.started = true;
        let f = t.advance(0.1, 0, 0);
        assert_eq!(f.score, 10);
        assert!(!f.won);
        for _ in 0..4 {
            t.advance(0.1, 0, 0);
        }
        assert!(t.frame().won);
        let time = t.tick;
        t.advance(0.1, 3, 3);
        assert_eq!(time, t.tick);
    }

    #[test]
    fn play_test() {
        let mut t = Tank::new();
        let mut last = 0;
        for i in 0..60 * 52 {
            let key = match i % 198 {
                0..=25 => 1,
                100..=120 => 2,
                _ => 0,
            };
            let f = t.advance(1. / 60., key, key & !last);
            last = key;
            if i % 300 == 90 || f.won {
                println!(
                    "{}s {} {:?}",
                    i / 60,
                    f.score,
                    f.rings.map(|r| ((r[0] * 10.) as i32, (r[1] * 10.) as i32))
                );
            }
            for r in f.rings {
                assert!(r[0].abs() < 5. && r[1] > -0.1 && r[1] < 4.5 && r[2].abs() < 0.51);
            }
            if f.won {
                break;
            }
        }
        assert!(t.frame().score > 0);
    }
}
