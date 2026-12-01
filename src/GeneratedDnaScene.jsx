import React,{useMemo,useRef,useState} from 'react';
import {Canvas,useFrame,useThree} from '@react-three/fiber';
import {OrbitControls} from '@react-three/drei';
import {Vector3} from 'three';
import {Check,X,Dna} from 'lucide-react';
import {annotateGeneratedDna,annotationLayout,FEATURE_KINDS} from '../shared/generated-dna-annotation.js';

// Prototype C: show the returned sequence as something you can look at, with
// each match placed on the bases it was found at. Everything drawn is an exact
// match or a translation; nothing here says the sequence works.
const BASE_COLOR={A:'#e8c37a',C:'#7db4f0',G:'#66dfb1',T:'#c79be8'};
const WIDTH=20;

function BaseRibbon({sequence,scale}){
  const bases=useMemo(()=>sequence.split(''),[sequence]);
  const thickness=Math.max(scale*.82,.012);
  return <group>
    {bases.map((base,index)=><mesh key={index} position={[-WIDTH/2+index*scale+scale/2,0,0]}>
      <boxGeometry args={[thickness,.5,.5]}/>
      <meshStandardMaterial color={BASE_COLOR[base]||'#e8737d'} roughness={.55}/>
    </mesh>)}
  </group>;
}

function FeatureSpan({span,selected,onSelect}){
  return <mesh position={[span.x,span.y,0]} onClick={event=>{event.stopPropagation();onSelect(selected?null:span.id);}}>
    <boxGeometry args={[span.extent,selected?.52:.34,.52]}/>
    <meshStandardMaterial color={span.color} emissive={span.color} emissiveIntensity={selected?.45:.12} roughness={.4}/>
  </mesh>;
}

// Labels live in one plain overlay and are positioned from the camera each
// rendered frame, so orbiting keeps every label over its own block.
function LabelProjector({spans,nodes}){
  const {camera,size}=useThree();
  const point=useRef(new Vector3()).current;
  useFrame(()=>{
    for(const span of spans){
      const node=nodes.current[span.id];
      if(!node)continue;
      point.set(span.x,span.y+.5,0).project(camera);
      const x=(point.x*.5+.5)*size.width,y=(-point.y*.5+.5)*size.height;
      node.style.transform=`translate3d(${Math.round(x)}px,${Math.round(y)}px,0) translate(-50%,-50%)`;
      node.style.visibility=point.z<1?'visible':'hidden';
    }
  });
  return null;
}

export default function GeneratedDnaScene({sequence,requestText=''}){
  const annotation=useMemo(()=>annotateGeneratedDna(sequence,requestText),[sequence,requestText]);
  const layout=useMemo(()=>annotationLayout(annotation,{width:WIDTH}),[annotation]);
  const [selected,setSelected]=useState(null);
  const nodes=useRef({});
  const chosen=annotation.features.find(feature=>feature.id===selected)||null;

  if(annotation.status==='absent')return <p role="status" className="generated-dna-empty">{annotation.note}</p>;

  return <section className="generated-dna" aria-label="What is in the generated sequence">
    <div className="generated-dna-canvas">
      <Canvas frameloop="demand" camera={{position:[0,3.4,15],fov:40}} dpr={[1,1.75]}
        gl={{antialias:true,alpha:false}} onPointerMissed={()=>setSelected(null)}>
        <color attach="background" args={['#0b1419']}/>
        <ambientLight intensity={1.15}/>
        <directionalLight position={[6,9,11]} intensity={1.9}/>
        <directionalLight position={[-8,-2,5]} color="#b0c9ed" intensity={.5}/>
        <BaseRibbon sequence={annotation.sequence} scale={layout.scale}/>
        {layout.spans.map(span=><FeatureSpan key={span.id} span={span} selected={span.id===selected} onSelect={setSelected}/>)}
        <LabelProjector spans={layout.spans} nodes={nodes}/>
        <OrbitControls enablePan={false} minDistance={6} maxDistance={30} maxPolarAngle={Math.PI/2}/>
      </Canvas>
      <div className="generated-dna-labels">
        {layout.spans.map(span=><button key={span.id} type="button" className="generated-span-label"
          ref={node=>{nodes.current[span.id]=node;}}
          data-selected={span.id===selected||undefined}
          onClick={()=>setSelected(span.id===selected?null:span.id)}>{span.feature.label}</button>)}
      </div>
    </div>

    <p className="generated-dna-figures">
      <Dna size={14} aria-hidden="true"/>
      {annotation.length} bases
      {annotation.gc!==null&&` · ${Math.round(annotation.gc*100)}% GC`}
      {` · ${annotation.features.length===1?'1 thing found':`${annotation.features.length} things found`}`}
    </p>

    {annotation.requested.length>0&&<ul className="generated-dna-requested" aria-label="What you asked for">
      {annotation.requested.map(item=><li key={item.id} data-satisfied={item.satisfied||undefined}>
        {item.satisfied?<Check size={13} aria-hidden="true"/>:<X size={13} aria-hidden="true"/>}
        <span><strong>{item.label}</strong><small>{item.note}</small></span>
      </li>)}
    </ul>}

    <ul className="generated-dna-legend" aria-label="What the colours mean">
      {[...new Set(annotation.features.map(feature=>feature.kind))].map(kind=><li key={kind}>
        <span className="generated-dna-swatch" style={{background:FEATURE_KINDS[kind].color}} aria-hidden="true"/>
        {FEATURE_KINDS[kind].label}
      </li>)}
    </ul>

    <p role="status" className="generated-dna-chosen">{chosen?chosen.detail:'Select a block to read exactly what was found there.'}</p>
    <p className="assumption">{annotation.note}</p>
  </section>;
}
