/* Adapted from @react-three/drei core/Line.js.
 * MIT License
 * Copyright (c) 2020 react-spring
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */
import React,{forwardRef,useMemo,useState,useLayoutEffect,useEffect} from 'react';
import {Vector2,Vector3,Vector4,Color} from 'three';
import {useThree} from '@react-three/fiber';
import {Line2,LineSegments2,LineMaterial,LineGeometry,LineSegmentsGeometry} from 'three-stdlib';
import {retainDisposable} from '../shared/disposable-lease.js';

/** Geometry changes must never dispose the stable material/program. */
const StableLine=forwardRef(function StableLine({points,color=0xffffff,vertexColors,linewidth,lineWidth,segments,dashed,...rest},ref){
  const size=useThree(state=>state.size),[material]=useState(()=>new LineMaterial());
  const itemSize=vertexColors?.[0]?.length===4?4:3;
  const geometry=useMemo(()=>{
    const result=segments?new LineSegmentsGeometry():new LineGeometry();
    const positions=points.map(point=>point instanceof Vector3||point instanceof Vector4?[point.x,point.y,point.z]:point instanceof Vector2?[point.x,point.y,0]:Array.isArray(point)&&point.length===2?[...point,0]:point);
    result.setPositions(positions.flat());
    if(vertexColors)result.setColors(vertexColors.map(value=>value instanceof Color?value.toArray():value).flat(),itemSize);
    return result;
  },[points,segments,vertexColors,itemSize]);
  // Object type changes with segments; attached primitive children update its
  // geometry without replacing the material or owning extra default resources.
  const line=useMemo(()=>segments?new LineSegments2(geometry,material):new Line2(geometry,material),[segments,material]);
  useLayoutEffect(()=>{line.computeLineDistances();},[geometry,line]);
  useLayoutEffect(()=>{if(dashed)material.defines.USE_DASH='';else delete material.defines.USE_DASH;material.needsUpdate=true;},[dashed,material]);
  useEffect(()=>retainDisposable(geometry),[geometry]);
  useEffect(()=>retainDisposable(material),[material]);
  return <primitive object={line} ref={ref} {...rest} dispose={null}>
    <primitive object={geometry} attach="geometry" dispose={null}/>
    <primitive object={material} attach="material" color={vertexColors?0xffffff:color} vertexColors={!!vertexColors} resolution={[size.width,size.height]} linewidth={linewidth??lineWidth??1} dashed={dashed} transparent={itemSize===4} {...rest} dispose={null}/>
  </primitive>;
});
export default StableLine;
