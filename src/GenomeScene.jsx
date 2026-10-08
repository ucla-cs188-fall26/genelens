import React, { useMemo, useRef, useState, useLayoutEffect } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { Text, Line, Html, OrbitControls } from "@react-three/drei";
import * as THREE from "three";
import { BASE_COLORS, complement, reverseComplement } from "../shared/model.js";
import { isSignalTrack, projectSignal, signalMaximum, normalizedSignal } from "./track-projection.js";
const colors = {
  genes: "#66dfb1",
  acetylation: "#d2a5fa",
  methylation: "#f3b776",
  conservation: "#71baf5",
  custom: "#b4bece",
};
const INSTANCE_CAPACITY = 384;
function BasePairs({ points, detailed, skeleton, labels, chrom, onSelect, onHover }) {
  const bonds=useRef(),sugars=useRef(),letters=useRef();
  const atlas=useMemo(()=>{
    const canvas=document.createElement("canvas");canvas.width=1280;canvas.height=256;
    const context=canvas.getContext("2d");context.font="bold 210px monospace";
    context.textAlign="center";context.textBaseline="middle";context.fillStyle="#ffffff";
    for(const [index,base] of [..."ACGTN"].entries())context.fillText(base,index*256+128,135);
    const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;
    return texture;
  },[]);
  const labelGeometry=useMemo(()=>{
    const geometry=new THREE.PlaneGeometry(.24,.29);
    geometry.setAttribute("glyph",new THREE.InstancedBufferAttribute(new Float32Array(INSTANCE_CAPACITY),1));
    geometry.setAttribute("letterColor",new THREE.InstancedBufferAttribute(new Float32Array(INSTANCE_CAPACITY*3),3));
    return geometry;
  },[]);
  const labelMaterial=useMemo(()=>new THREE.ShaderMaterial({
    uniforms:{atlas:{value:atlas}},transparent:true,depthWrite:false,
    vertexShader:`attribute float glyph; attribute vec3 letterColor; varying vec2 letterUV; varying vec3 tint;
      void main(){letterUV=vec2((uv.x+glyph)/5.0,uv.y);tint=letterColor;
      gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.0);}`,
    fragmentShader:`uniform sampler2D atlas; varying vec2 letterUV; varying vec3 tint;
      void main(){vec4 ink=texture2D(atlas,letterUV);if(ink.a<0.05)discard;gl_FragColor=vec4(tint,ink.a);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }`,
  }),[atlas]);
  useLayoutEffect(()=>()=>{atlas.dispose();labelGeometry.dispose();labelMaterial.dispose();},[atlas,labelGeometry,labelMaterial]);
  useLayoutEffect(()=>{
    const transform=new THREE.Object3D(),a=new THREE.Vector3(),b=new THREE.Vector3(),delta=new THREE.Vector3(),up=new THREE.Vector3(0,1,0),color=new THREE.Color();
    for(const [index,point] of points.entries())for(let strand=0;strand<2;strand++){
      const instance=index*2+strand,base=strand?complement(point.base):point.base;
      a.set(...(strand?[point.x,0,0]:point.a));b.set(...(strand?point.b:[point.x,0,0]));
      delta.copy(b).sub(a);transform.position.copy(a).add(b).multiplyScalar(.5);
      transform.quaternion.setFromUnitVectors(up,delta.clone().normalize());
      transform.scale.set(detailed?.065:.035,delta.length(),detailed?.065:.035);transform.updateMatrix();
      bonds.current.setMatrixAt(instance,transform.matrix);bonds.current.setColorAt(instance,color.set(BASE_COLORS[base]));
      transform.position.set(...(strand?point.b:point.a));transform.quaternion.identity();transform.scale.setScalar(1);transform.updateMatrix();
      sugars.current.setMatrixAt(instance,transform.matrix);sugars.current.setColorAt(instance,color.set(strand?"#8198d4":"#81e0c2"));
      transform.position.set(point.x,strand?-1.8:1.8,0);transform.updateMatrix();letters.current.setMatrixAt(instance,transform.matrix);
      labelGeometry.attributes.glyph.setX(instance,"ACGTN".indexOf(base));
      color.set(BASE_COLORS[base]);labelGeometry.attributes.letterColor.setXYZ(instance,color.r,color.g,color.b);
    }
    for(const ref of [bonds,sugars,letters]){
      ref.current.count=points.length*2;ref.current.instanceMatrix.needsUpdate=true;
      if(ref.current.instanceColor)ref.current.instanceColor.needsUpdate=true;
      ref.current.computeBoundingSphere();
    }
    labelGeometry.attributes.glyph.needsUpdate=true;labelGeometry.attributes.letterColor.needsUpdate=true;
  },[points,detailed,labelGeometry]);
  const feature=(event)=>{
    const point=points[Math.floor(event.instanceId/2)];
    return point?{kind:"Base pair",name:`${point.base} · ${complement(point.base)}`,start:Math.floor(point.coord),end:Math.floor(point.coord)+1,
      description:`Watson–Crick pairing · ${chrom}:${Math.floor(point.coord)+1}`}:null;
  };
  const interaction={onPointerOver:(event)=>{event.stopPropagation();const selected=feature(event);if(selected)onHover(selected);},
    onPointerOut:()=>onHover(null),onClick:(event)=>{event.stopPropagation();const selected=feature(event);if(selected)onSelect(selected);}};
  return <group>
    <instancedMesh ref={bonds} args={[undefined,undefined,INSTANCE_CAPACITY]} visible={!skeleton} {...interaction}>
      <cylinderGeometry args={[1,1,1,6]}/><meshStandardMaterial/>
    </instancedMesh>
    <instancedMesh ref={sugars} args={[undefined,undefined,INSTANCE_CAPACITY]} visible={detailed} {...interaction}>
      <sphereGeometry args={[.13,10,8]}/><meshStandardMaterial roughness={.4}/>
    </instancedMesh>
    <instancedMesh ref={letters} args={[labelGeometry,labelMaterial,INSTANCE_CAPACITY]} visible={labels} {...interaction}/>
  </group>;
}
function Molecule({ state, view, data, onSelect, onHover, peers }) {
  const group = useRef();
  const span = view.span,
    min = view.center - span / 2,
    max = view.center + span / 2,
    detailed = span <= 180,
    skeleton = span > 3000;
  const count = Math.min(
      detailed ? 180 : skeleton ? 120 : 100,
      detailed ? Math.ceil(max)-Math.ceil(min) : Math.ceil(span),
    ),
    step = span / (count - 1);
  const points = useMemo(
    () =>
      Array.from({ length: count }, (_, i) => {
        const coord = detailed ? Math.ceil(min)+i+.5 : min + i * step,
          x = ((coord-view.center)/span)*22,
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
    [count, step, min, span, view.center, detailed, data?.sequence, data?.start, state.start],
  );
  const lines = useMemo(
    () => [points.map((p) => p.a), points.map((p) => p.b)],
    [points],
  );
  const trackMaxima=useMemo(()=>new Map((data?.tracks||[]).map(track=>[track.id,signalMaximum(track.features)])),[data?.tracks]);
  const projectedTracks=useMemo(()=>(data?.tracks||[])
    .filter(track=>state.overlays[track.kind]!==false&&state.overlays[track.id]!==false)
    .map(track=>{
      const visible=track.features.filter(feature=>feature.end>min&&feature.start<max);
      const signal=isSignalTrack(track);
      return {...track,signal,maximum:track.kind==="conservation"?1:trackMaxima.get(track.id),features:signal?projectSignal(visible,min,max,160):visible.slice(0,160),
        overflow:!signal&&visible.length>160?visible.slice(160):[],visibleCount:visible.length};
    }),[data?.tracks,trackMaxima,state.overlays,min,max]);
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
            const segment = data?.sequence?.slice(g.position - data.start, g.position - data.start + 23) || "";
            const oriented = g.strand === "-" ? reverseComplement(segment) : segment;
            const matches = oriented.slice(0, 20) === g.sequence && /^[ACGT]GG$/.test(oriented.slice(20));
            const binding = matches ? "Sequence/PAM matches displayed reference; function remains unverified." : "Schematic only: supplied guide/PAM does not match displayed reference.";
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
                    description: `Guide ${g.sequence} · PAM ${g.pam || "NGG"} · strand ${g.strand || "+"}. ${binding}`,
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
                    description: binding,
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
                  Cas9 · {g.id}{matches ? "" : " · schematic"}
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
      <BasePairs points={points} detailed={detailed} skeleton={skeleton}
        labels={span<=90 && Boolean(data?.sequence)} chrom={state.chrom}
        onSelect={onSelect} onHover={onHover}/>
      {projectedTracks
        .flatMap((t, row) =>
          t.features
            .map((f, i) => {
              const start = Math.max(min, f.start),
                end = Math.min(max, f.end),
                width = Math.max(0.04, ((end - start) / span) * 22),
                x = (((start + end) / 2 - view.center) / span) * 22;
              return (
                <mesh
                  key={t.id + i}
                  position={[x, -3 - row * 0.52, 0]}
                  scale={[width,t.signal?normalizedSignal(f.value,t.maximum):1,1]}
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
                  <boxGeometry args={[1, 0.16, 0.55]} />
                  <meshStandardMaterial
                    color={colors[t.kind] || colors.custom}
                    transparent
                    opacity={0.65}
                  />
                </mesh>
              );
            }),
        )}
      {projectedTracks.map((track,row)=>track.overflow.length>0&&
        <Html key={track.id+"-overflow"} position={[0,-3-row*.52,.6]} center>
          <button className="scene-user" onClick={()=>onSelect({kind:"Track overflow",name:`${track.overflow.length} additional ${track.label||track.kind} features`,
            start:min,end:max,details:{visibleFeatureCount:track.visibleCount,displayedFeatureCount:160,additionalFeatures:track.overflow}})}>
            3D detail: 160 / {track.visibleCount} features · inspect remaining
          </button>
        </Html>)}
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
