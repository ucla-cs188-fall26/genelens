import React, { useMemo, useRef, useState, useLayoutEffect } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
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
function BasePairs({ points, detailed, skeleton, labels, chrom, onSelect, onHover, interactionMode, onRange, selectedRange, editableStart, editableLength }) {
  const bonds=useRef(),sugars=useRef(),letters=useRef(),pickTargets=useRef();
  const selectionDrag=useRef(null);
  useLayoutEffect(()=>{onHover(null);},[points,onHover]);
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
      const offset=Math.floor(point.coord)-editableStart;
      const highlighted=selectedRange&&offset>=selectedRange.start&&offset<selectedRange.end;
      bonds.current.setMatrixAt(instance,transform.matrix);bonds.current.setColorAt(instance,color.set(highlighted?"#fff19c":BASE_COLORS[base]));
      transform.position.set(...(strand?point.b:point.a));transform.quaternion.identity();transform.scale.setScalar(1);transform.updateMatrix();
      sugars.current.setMatrixAt(instance,transform.matrix);sugars.current.setColorAt(instance,color.set(strand?"#8198d4":"#81e0c2"));
      transform.position.set(point.x,strand?-1.8:1.8,0);transform.scale.setScalar(Math.min(3,72/Math.max(1,points.length)));transform.updateMatrix();letters.current.setMatrixAt(instance,transform.matrix);
      labelGeometry.attributes.glyph.setX(instance,"ACGTN".indexOf(base));
      color.set(BASE_COLORS[base]);labelGeometry.attributes.letterColor.setXYZ(instance,color.r,color.g,color.b);
      transform.position.set(point.x,0,2.2);transform.quaternion.identity();
      transform.scale.set(Math.max(.04,Math.abs(points[1]?.x-points[0]?.x)||.3),4,.02);transform.updateMatrix();
      pickTargets.current.setMatrixAt(instance,transform.matrix);
    }
    for(const ref of [bonds,sugars,letters,pickTargets]){
      ref.current.count=points.length*2;ref.current.instanceMatrix.needsUpdate=true;
      if(ref.current.instanceColor)ref.current.instanceColor.needsUpdate=true;
      ref.current.computeBoundingSphere();
    }
    labelGeometry.attributes.glyph.needsUpdate=true;labelGeometry.attributes.letterColor.needsUpdate=true;
  },[points,detailed,labelGeometry,selectedRange,editableStart]);
  const feature=(event)=>{
    const point=points[Math.floor(event.instanceId/2)];
    return point?{kind:"Base pair",name:`${point.base} · ${complement(point.base)}`,start:Math.floor(point.coord),end:Math.floor(point.coord)+1,
      description:`Watson–Crick pairing · ${chrom}:${Math.floor(point.coord)+1}`}:null;
  };
  const publishRange=(offset,final=false)=>{
    const drag=selectionDrag.current;
    if(!drag||!Number.isFinite(offset))return;
    drag.end=Math.max(0,Math.min(editableLength-1,offset));
    onRange?.({start:Math.min(drag.start,drag.end),end:Math.max(drag.start,drag.end)+1},final);
  };
  const pointerOffset=event=>{
    const first=points[0],last=points.at(-1);
    if(!first||!last||last.x===first.x)return null;
    // Intersect the pointer ray with the molecule's local plane, so capture
    // keeps extending the range even after leaving the initial base mesh.
    const localRay=event.ray.clone().applyMatrix4(event.object.matrixWorld.clone().invert());
    const position=localRay.intersectPlane(new THREE.Plane(new THREE.Vector3(0,0,1),0),new THREE.Vector3());
    return position?Math.floor(first.coord+(position.x-first.x)/(last.x-first.x)*(last.coord-first.coord))-editableStart:null;
  };
  const interaction={onPointerOver:(event)=>{event.stopPropagation();const selected=feature(event);if(selected)onHover(selected);},
    onPointerOut:()=>onHover(null),
    onPointerDown:event=>{
      if(interactionMode!=="select"||!detailed||event.button!==0)return;
      event.stopPropagation();
      const point=points[Math.floor(event.instanceId/2)];
      const offset=point?Math.floor(point.coord)-editableStart:-1;
      if(offset<0||offset>=editableLength)return;
      selectionDrag.current={start:offset,end:offset,x:event.clientX,y:event.clientY,moved:false};publishRange(offset);
      event.target.setPointerCapture?.(event.pointerId);
    },
    onPointerMove:event=>{
      if(!selectionDrag.current){event.stopPropagation();const hovered=feature(event);if(hovered)onHover(hovered);return;}
      event.stopPropagation();
      const drag=selectionDrag.current;
      if(Math.hypot(event.clientX-drag.x,event.clientY-drag.y)>3)drag.moved=true;
      if(drag.moved)publishRange(pointerOffset(event));
    },
    onPointerUp:event=>{
      if(!selectionDrag.current)return;
      event.stopPropagation();publishRange(selectionDrag.current.moved?pointerOffset(event):selectionDrag.current.start,true);selectionDrag.current=null;
      event.target.releasePointerCapture?.(event.pointerId);
    },
    onPointerCancel:()=>{selectionDrag.current=null;},
    onClick:(event)=>{event.stopPropagation();if(interactionMode==="select")return;const selected=feature(event);if(selected)onSelect(selected);}};
  return <group>
    {/* Selection targets cover each base's column, not only its tiny bond.
        This makes an initial drag reliable without requiring a preparatory click. */}
    <instancedMesh ref={pickTargets} args={[undefined,undefined,INSTANCE_CAPACITY]}
      visible={interactionMode==="select"&&detailed} {...interaction}>
      <boxGeometry args={[1,1,1]}/><meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false}/>
    </instancedMesh>
    <instancedMesh ref={bonds} args={[undefined,undefined,INSTANCE_CAPACITY]} visible={!skeleton} {...interaction}>
      <cylinderGeometry args={[1,1,1,6]}/><meshStandardMaterial/>
    </instancedMesh>
    <instancedMesh ref={sugars} args={[undefined,undefined,INSTANCE_CAPACITY]} visible={detailed} {...interaction}>
      <sphereGeometry args={[.13,10,8]}/><meshStandardMaterial roughness={.4}/>
    </instancedMesh>
    <instancedMesh ref={letters} args={[labelGeometry,labelMaterial,INSTANCE_CAPACITY]} visible={labels} {...interaction}/>
  </group>;
}
function TrackInstances({ track, row, min, max, center, span, onSelect, onHover }) {
  const mesh=useRef();
  useLayoutEffect(()=>{
    const transform=new THREE.Object3D();
    for(const [index,feature] of track.features.entries()){
      const start=Math.max(min,feature.start),end=Math.min(max,feature.end);
      transform.position.set((((start+end)/2-center)/span)*22,-3-row*.52,0);
      transform.scale.set(Math.max(.04,((end-start)/span)*22),track.signal?normalizedSignal(feature.value,track.maximum):1,1);
      transform.updateMatrix();mesh.current.setMatrixAt(index,transform.matrix);
    }
    mesh.current.count=track.features.length;
    mesh.current.instanceMatrix.needsUpdate=true;
    mesh.current.computeBoundingSphere();
  },[track.features,track.signal,track.maximum,row,min,max,center,span]);
  return <instancedMesh ref={mesh} args={[undefined,undefined,160]}
    onPointerOver={event=>{
      event.stopPropagation();const feature=track.features[event.instanceId];
      if(feature)onHover({...feature,kind:track.kind,track:track.id});
    }} onPointerOut={()=>onHover(null)}
    onClick={event=>{
      event.stopPropagation();const feature=track.features[event.instanceId];
      if(feature)onSelect({...feature,kind:track.kind,track:track.id,url:track.url});
    }}>
    <boxGeometry args={[1,.16,.55]}/>
    <meshStandardMaterial color={colors[track.kind]||colors.custom} transparent opacity={.65}/>
  </instancedMesh>;
}
function Molecule({ state, view, data, onSelect, onHover, peers, interactionMode, onRange, selectedRange }) {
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
        onSelect={onSelect} onHover={onHover} interactionMode={interactionMode} onRange={onRange}
        selectedRange={selectedRange} editableStart={state.start} editableLength={state.sequence.length}/>
      {projectedTracks.map((track,row)=><TrackInstances key={track.id} track={track} row={row}
        min={min} max={max} center={view.center} span={span} onSelect={onSelect} onHover={onHover}/>)}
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
function Chromosomes({ chromosomes, state, onChromosome, onHover }) {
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
            <Html position={[0.2, -height / 2 - 0.7, 0]} center style={{ pointerEvents: "none", color: selected ? "#a1f5d1" : "#b7c3d2", fontSize: 13 }}>
              {c.name.replace("chr", "")}
            </Html>
          </group>
        );
      })}
    </group>
  );
}
function ChromosomeOverview({ chromosomes, state, view, onNavigate, onHover }) {
  const size = chromosomes.find(c => c.name === state.chrom)?.size || Math.max(state.start + state.sequence.length, 1);
  const locus = state.sequence.length ? state.start + state.sequence.length / 2 : view.center;
  const marker = THREE.MathUtils.clamp(locus / size, 0, 1) * 22 - 11;
  const navigate = event => {
    event.stopPropagation();
    const local = event.object.worldToLocal(event.point.clone());
    const center = THREE.MathUtils.clamp((local.x + 11) / 22, 0, 1) * size;
    onNavigate?.(Math.round(center), Math.min(size, 100000));
  };
  return <group>
    <mesh onClick={navigate} onPointerOver={() => onHover({ kind: "Chromosome", name: state.chrom, start: 0, end: size,
      description: `${size.toLocaleString()} base pairs. Schematic coordinate overview, not measured chromosome conformation. Click to explore a region.` })}
      onPointerOut={() => onHover(null)}>
      <boxGeometry args={[22, 1.1, .8]} />
      <meshStandardMaterial color="#66dfb1" roughness={.45} />
    </mesh>
    <mesh position={[marker, 0, .5]}>
      <boxGeometry args={[Math.max(.12, Math.min(22, state.sequence.length / size * 22)), 1.4, .16]} />
      <meshStandardMaterial color="#f3b776" emissive="#f3b776" emissiveIntensity={.35} />
    </mesh>
    <Html position={[0, 2, 0]} center style={{ whiteSpace: "nowrap", pointerEvents: "none", color: "#d7ece4" }}>
      <strong>{state.chrom}</strong> · {(size / 1e6).toFixed(2)} Mb
    </Html>
    <Html position={[-11, -1.6, 0]} center style={{ pointerEvents: "none", color: "#a9bbc8", fontSize: 12 }}>0</Html>
    <Html position={[11, -1.6, 0]} center style={{ whiteSpace: "nowrap", pointerEvents: "none", color: "#a9bbc8", fontSize: 12 }}>{size.toLocaleString()} bp</Html>
    <Html position={[0, -3, 0]} center style={{ whiteSpace: "nowrap", pointerEvents: "none", color: "#a9bbc8", fontSize: 12 }}>
      Click chromosome to explore · orange marker: opened DNA locus · schematic, not physical folding
    </Html>
  </group>;
}
function CameraFraming({ level, savedCamera, controls }) {
  const { camera, size } = useThree();
  useLayoutEffect(() => {
    const aspect=Math.max(.2,size.width/Math.max(1,size.height));
    const distance=Math.max(22,13/(Math.tan(THREE.MathUtils.degToRad(camera.fov/2))*aspect));
    const valid=savedCamera?.position?.length===3&&savedCamera?.target?.length===3&&
      [...savedCamera.position,...savedCamera.target].every(Number.isFinite);
    if(valid)camera.position.fromArray(savedCamera.position);
    else camera.position.set(0, 2, distance);
    const target=valid?new THREE.Vector3().fromArray(savedCamera.target):new THREE.Vector3();
    camera.lookAt(target);
    if(controls.current){controls.current.target.copy(target);controls.current.update();}
    camera.updateProjectionMatrix();
  }, [camera, level, size.width, size.height, controls,
    savedCamera?.position?.[0],savedCamera?.position?.[1],savedCamera?.position?.[2],
    savedCamera?.target?.[0],savedCamera?.target?.[1],savedCamera?.target?.[2]]);
  return null;
}
export default function GenomeScene(props) {
  const [lost, setLost] = useState(false);
  const controls=useRef();
  const level = props.sceneLevel || (props.view.span >= 5000000 ? "genome" : "sequence");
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
      <CameraFraming level={level} savedCamera={props.view.camera} controls={controls} />
      {level === "genome" ? (
        <Chromosomes {...props} />
      ) : props.sceneLevel === "chromosome" ? (
        <ChromosomeOverview {...props} />
      ) : (
        <Molecule {...props} />
      )}
      <OrbitControls
        key={level}
        ref={controls}
        onEnd={()=>{
          if(props.interactionMode==="select"||!controls.current)return;
          props.onCameraChange?.({position:controls.current.object.position.toArray(),target:controls.current.target.toArray()});
        }}
        enabled={props.interactionMode!=="select"}
        enableZoom={false}
        enablePan
        enableRotate
        enableDamping={false}
        mouseButtons={{ LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.PAN, RIGHT: THREE.MOUSE.PAN }}
      />
    </Canvas>
  );
}
