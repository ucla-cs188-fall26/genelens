import React, { useMemo, useRef, useState, useEffect } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { Text, Line, Html, OrbitControls } from "@react-three/drei";
import * as THREE from "three";
import { BASE_COLORS, complement } from "../shared/model.js";
const colors = {
  genes: "#66dfb1",
  acetylation: "#d2a5fa",
  methylation: "#f3b776",
  conservation: "#71baf5",
  custom: "#b4bece",
};
function Bond({ a, b, color, opacity = 1, radius = 0.035 }) {
  const { mid, q, len } = useMemo(() => {
    const va = new THREE.Vector3(...a),
      vb = new THREE.Vector3(...b),
      delta = vb.clone().sub(va);
    return {
      mid: va.clone().add(vb).multiplyScalar(0.5),
      q: new THREE.Quaternion().setFromUnitVectors(
        new THREE.Vector3(0, 1, 0),
        delta.clone().normalize(),
      ),
      len: delta.length(),
    };
  }, [...a, ...b]);
  return (
    <mesh position={mid} quaternion={q}>
      <cylinderGeometry args={[radius, radius, len, 6]} />
      <meshStandardMaterial color={color} transparent opacity={opacity} />
    </mesh>
  );
}
function Molecule({ state, view, data, onSelect, onHover, peers }) {
  const group = useRef();
  const span = view.span,
    min = view.center - span / 2,
    max = view.center + span / 2,
    detailed = span <= 180,
    skeleton = span > 3000;
  const count = Math.min(
      detailed ? 160 : skeleton ? 120 : 100,
      Math.ceil(span),
    ),
    step = span / (count - 1);
  const points = useMemo(
    () =>
      Array.from({ length: count }, (_, i) => {
        const coord = min + i * step,
          x = (i / (count - 1) - 0.5) * 22,
          angle = detailed
            ? (coord / 10.5) * Math.PI * 2
            : (i / (count - 1)) * Math.PI * 16;
        return {
          coord,
          x,
          a: [x, Math.cos(angle) * 1.15, Math.sin(angle) * 1.15],
          b: [x, -Math.cos(angle) * 1.15, -Math.sin(angle) * 1.15],
          base: data?.sequence?.[Math.floor(coord - data.start)] || "N",
          index: Math.floor(coord - state.start),
        };
      }),
    [count, step, min, data?.sequence, data?.start, state.start],
  );
  const lines = useMemo(
    () => [points.map((p) => p.a), points.map((p) => p.b)],
    [points],
  );
  useFrame((_, delta) => {
    if (group.current) {
      const target = view.rotation || 0;
      group.current.rotation.x = THREE.MathUtils.damp(
        group.current.rotation.x,
        target,
        8,
        delta,
      );
    }
  });
  return (
    <group ref={group}>
      {lines.map((line, i) => (
        <Line
          key={i}
          points={line}
          color={i ? "#607cb9" : "#64cbb7"}
          lineWidth={skeleton ? 3 : 5}
        />
      ))}
      {state.overlays.crispr !== false &&
        (
          state.analyses.findLast((a) =>
            a.result?.selected?.some(
              (g) => g.sequence && Number.isFinite(g.position),
            ),
          )?.result.selected || []
        )
          .filter(
            (g) =>
              (!g.chrom || g.chrom === state.chrom) &&
              g.position + 23 > min &&
              g.position < max,
          )
          .slice(0, 12)
          .map((g) => {
            const x = ((g.position + 10 - view.center) / span) * 22,
              width = Math.min(22, (20 / span) * 22);
            return (
              <group
                key={g.id}
                position={[x, 0, 0]}
                onPointerOver={(e) => {
                  e.stopPropagation();
                  onHover({
                    kind: "CRISPR–Cas9 complex",
                    name: g.id,
                    start: g.position,
                    end: g.position + 23,
                    description: `Guide ${g.sequence} · PAM ${g.pam || "NGG"} · strand ${g.strand || "+"}`,
                  });
                }}
                onPointerOut={() => onHover(null)}
                onClick={(e) => {
                  e.stopPropagation();
                  onSelect({
                    kind: "CRISPR guide",
                    name: g.id,
                    start: g.position,
                    end: g.position + 23,
                    description: "Selected by the guide library optimizer",
                    details: g,
                  });
                }}
              >
                <mesh
                  position={[0, 0.5, -0.3]}
                  scale={[Math.max(0.7, width / 2), 1.7, 1.3]}
                >
                  <icosahedronGeometry args={[1, 2]} />
                  <meshStandardMaterial
                    color="#d2a5fa"
                    transparent
                    opacity={0.2}
                    roughness={0.6}
                    depthWrite={false}
                  />
                </mesh>
                <Line
                  points={[
                    [-width / 2, 1.6, 0.3],
                    [width / 2, 1.6, 0.3],
                  ]}
                  color="#f3b776"
                  lineWidth={6}
                />
                <Text position={[0, 3.2, 0]} fontSize={0.3} color="#d2a5fa">
                  Cas9 · {g.id}
                </Text>
                <mesh
                  position={[
                    ((g.position + 21.5 - view.center) / span) * 22 - x,
                    0,
                    0,
                  ]}
                >
                  <sphereGeometry args={[0.22, 12, 8]} />
                  <meshStandardMaterial
                    color="#f3b776"
                    emissive="#f3b776"
                    emissiveIntensity={0.3}
                  />
                </mesh>
              </group>
            );
          })}
      {!skeleton &&
        points.map((p, i) => (
          <group
            key={i}
            onPointerOver={(e) => {
              e.stopPropagation();
              onHover({
                kind: "Base pair",
                name: `${p.base} · ${complement(p.base)}`,
                start: Math.floor(p.coord),
                end: Math.floor(p.coord) + 1,
                description: `${state.chrom}:${Math.floor(p.coord) + 1} · ${i === 0 ? "5′" : "Watson–Crick pairing"}`,
              });
            }}
            onPointerOut={() => onHover(null)}
            onClick={(e) => {
              e.stopPropagation();
              onSelect({
                kind: "Base pair",
                name: p.base,
                start: Math.floor(p.coord),
                end: Math.floor(p.coord) + 1,
                description: `Complement ${complement(p.base)} · ${state.chrom}`,
              });
            }}
          >
            <Bond
              a={p.a}
              b={[p.x, 0, 0]}
              color={BASE_COLORS[p.base]}
              radius={detailed ? 0.065 : 0.035}
            />
            <Bond
              a={[p.x, 0, 0]}
              b={p.b}
              color={BASE_COLORS[complement(p.base)]}
              radius={detailed ? 0.065 : 0.035}
            />
            {detailed &&
              [p.a, p.b].map((pos, k) => (
                <mesh key={k} position={pos}>
                  <sphereGeometry args={[0.13, 10, 8]} />
                  <meshStandardMaterial
                    color={k ? "#8198d4" : "#81e0c2"}
                    roughness={0.4}
                  />
                </mesh>
              ))}
            {span <= 90 && data?.sequence && (
              <>
                <Text
                  position={[p.x, 1.8, 0]}
                  fontSize={0.2}
                  color={BASE_COLORS[p.base]}
                >
                  {p.base}
                </Text>
                <Text
                  position={[p.x, -1.8, 0]}
                  fontSize={0.2}
                  color={BASE_COLORS[complement(p.base)]}
                >
                  {complement(p.base)}
                </Text>
              </>
            )}
          </group>
        ))}
      {data?.tracks
        ?.filter(
          (t) =>
            state.overlays[t.kind] !== false && state.overlays[t.id] !== false,
        )
        .flatMap((t, row) =>
          t.features
            .filter((f) => f.end > min && f.start < max)
            .slice(0, 160)
            .map((f, i) => {
              const start = Math.max(min, f.start),
                end = Math.min(max, f.end),
                width = Math.max(0.04, ((end - start) / span) * 22),
                x = (((start + end) / 2 - view.center) / span) * 22;
              return (
                <mesh
                  key={t.id + i}
                  position={[x, -3 - row * 0.52, 0]}
                  onPointerOver={(e) => {
                    e.stopPropagation();
                    onHover({ ...f, kind: t.kind, track: t.id });
                  }}
                  onPointerOut={() => onHover(null)}
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelect({ ...f, kind: t.kind, track: t.id, url: t.url });
                  }}
                >
                  <boxGeometry args={[width, 0.16, 0.55]} />
                  <meshStandardMaterial
                    color={colors[t.kind] || colors.custom}
                    transparent
                    opacity={0.65}
                  />
                </mesh>
              );
            }),
        )}
      {state.annotations
        .filter((a) => a.end + state.start > min && a.start + state.start < max)
        .map((a) => (
          <mesh
            key={a.id}
            position={[
              (((a.start + a.end) / 2 + state.start - view.center) / span) * 22,
              2.8,
              0,
            ]}
            onClick={() =>
              onSelect({
                ...a,
                start: a.start + state.start,
                end: a.end + state.start,
                kind: "Annotation",
              })
            }
          >
            <boxGeometry
              args={[Math.max(0.05, ((a.end - a.start) / span) * 22), 0.2, 0.5]}
            />
            <meshStandardMaterial color={a.color} transparent opacity={0.8} />
          </mesh>
        ))}
      {peers
        .filter(
          (p) =>
            p.cursor !== null &&
            p.cursor + state.start >= min &&
            p.cursor + state.start <= max,
        )
        .map((p) => (
          <group
            key={p.connectionId}
            position={[
              ((p.cursor + state.start - view.center) / span) * 22,
              3.45,
              0,
            ]}
          >
            <Line
              points={[
                [0, -1, 0],
                [0, 0, 0],
              ]}
              color={p.user.color}
              lineWidth={2}
            />
            <Html center>
              <span className="scene-user" style={{ background: p.user.color }}>
                {p.user.name}
              </span>
            </Html>
          </group>
        ))}
    </group>
  );
}
function Chromosomes({ chromosomes, state, view, onChromosome, onHover }) {
  const cs = chromosomes.slice(0, 32),
    maximum = Math.max(...cs.map((c) => c.size), 1);
  return (
    <group>
      {cs.map((c, i) => {
        const x = ((i % 12) - 5.5) * 1.8,
          y = 3 - Math.floor(i / 12) * 4.5,
          height = 1.1 + (2.4 * c.size) / maximum,
          selected = c.name === state.chrom;
        return (
          <group
            key={c.name}
            position={[x, y, 0]}
            onPointerOver={() =>
              onHover({
                kind: "Chromosome",
                name: c.name,
                description: `${c.size.toLocaleString()} base pairs · ${state.genome}`,
                start: 0,
                end: c.size,
              })
            }
            onPointerOut={() => onHover(null)}
            onClick={() => onChromosome(c)}
          >
            <mesh rotation={[0, 0, 0.13]}>
              <capsuleGeometry args={[0.19, height, 6, 10]} />
              <meshStandardMaterial
                color={selected ? "#66dfb1" : "#5b7189"}
                roughness={0.5}
              />
            </mesh>
            <mesh position={[0.42, 0, 0]} rotation={[0, 0, -0.13]}>
              <capsuleGeometry args={[0.19, height, 6, 10]} />
              <meshStandardMaterial color={selected ? "#a1f5d1" : "#7c8ea3"} />
            </mesh>
            <Text
              position={[0.2, -height / 2 - 0.7, 0]}
              color={selected ? "#a1f5d1" : "#b7c3d2"}
              fontSize={0.28}
            >
              {c.name.replace("chr", "")}
            </Text>
          </group>
        );
      })}
    </group>
  );
}
export default function GenomeScene(props) {
  const [lost, setLost] = useState(false);
  return lost ? (
    <div className="scene-fallback">
      3D context unavailable. Use the synchronized sequence and track view
      above.
    </div>
  ) : (
    <Canvas
      camera={{ position: [0, 2, 21], fov: 36 }}
      dpr={[1, 1.5]}
      gl={{ antialias: true, alpha: true, powerPreference: "high-performance" }}
      onCreated={({ gl }) =>
        gl.domElement.addEventListener("webglcontextlost", () => setLost(true))
      }
    >
      <ambientLight intensity={1.4} />
      <directionalLight position={[8, 10, 12]} intensity={2.1} />
      <pointLight position={[-10, -2, 6]} color="#66dfb1" intensity={40} />
      {props.view.span >= 5000000 ? (
        <Chromosomes {...props} />
      ) : (
        <Molecule {...props} />
      )}
      <OrbitControls
        enableZoom={false}
        enablePan={false}
        enableRotate={false}
      />
    </Canvas>
  );
}
