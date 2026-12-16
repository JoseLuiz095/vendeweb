import {useEffect,useRef,useState} from 'react';
import * as THREE from 'three';
import {STLLoader} from 'three/examples/jsm/loaders/STLLoader.js';
import {OrbitControls} from 'three/examples/jsm/controls/OrbitControls.js';
import {validateStlPositions} from './stlInspection';
export default function STLViewport({buffer,onDimensions,onError,downloadPngAs}:{buffer:ArrayBuffer;onDimensions:(size:number[])=>void;onError:(message:string)=>void;downloadPngAs?:string}){
 const host=useRef<HTMLDivElement>(null),actions=useRef<{reset:()=>void;zoom:(factor:number)=>void;downloadPng:()=>void}|undefined>(undefined),[available,setAvailable]=useState(false);
 useEffect(()=>{
  const mount=host.current;if(!mount)return;
  let renderer:THREE.WebGLRenderer|undefined,geometry:THREE.BufferGeometry|undefined,material:THREE.Material|undefined,controls:OrbitControls|undefined,observer:ResizeObserver|undefined;
  setAvailable(false);onError('');
  try{
   geometry=new STLLoader().parse(buffer);validateStlPositions(geometry.getAttribute('position').array);
   geometry.computeBoundingBox();const box=geometry.boundingBox!,size=box.getSize(new THREE.Vector3()),extent=Math.max(size.x,size.y,size.z);
   if(!Number.isFinite(extent)||extent<=0)throw new Error('O modelo não possui dimensões válidas.');
   onDimensions([size.x,size.y,size.z]);geometry.center();geometry.scale(2/extent,2/extent,2/extent);geometry.computeVertexNormals();
   const scene=new THREE.Scene();scene.background=new THREE.Color('#f3f5fb');
   material=new THREE.MeshStandardMaterial({color:'#6366bb',roughness:.65,metalness:.1,side:THREE.DoubleSide});const mesh=new THREE.Mesh(geometry,material);mesh.rotation.x=-Math.PI/2;scene.add(mesh);
   scene.add(new THREE.HemisphereLight(0xffffff,0x626b83,2.5));const light=new THREE.DirectionalLight(0xffffff,3);light.position.set(4,5,3);scene.add(light);
   const camera=new THREE.PerspectiveCamera(38,1,.01,100);camera.position.set(3,2.2,3);
   renderer=new THREE.WebGLRenderer({antialias:true});renderer.setPixelRatio(Math.min(devicePixelRatio||1,2));renderer.domElement.setAttribute('aria-label','Modelo STL interativo');renderer.domElement.tabIndex=0;mount.appendChild(renderer.domElement);
   const draw=()=>renderer?.render(scene,camera);
   controls=new OrbitControls(camera,renderer.domElement);controls.enableDamping=false;controls.minDistance=.5;controls.maxDistance=12;controls.target.set(0,0,0);controls.update();controls.saveState();controls.addEventListener('change',draw);
   actions.current={
    reset:()=>{controls?.reset();draw();},
    zoom:factor=>{camera.position.sub(controls!.target).multiplyScalar(factor).add(controls!.target);controls?.update();draw();},
    downloadPng:()=>{
     if(!downloadPngAs||!renderer)return;
     draw();
     renderer.domElement.toBlob(blob=>{
      if(!blob){onError('Não foi possível guardar a imagem da prévia.');return;}
      const url=URL.createObjectURL(blob), link=document.createElement('a');
      link.href=url;link.download=downloadPngAs;link.click();
      setTimeout(()=>URL.revokeObjectURL(url),1000);
     });
    },
   };
   const resize=()=>{if(!renderer)return;const width=Math.max(1,mount.clientWidth),height=300;camera.aspect=width/height;camera.updateProjectionMatrix();renderer.setSize(width,height);draw();};
   observer=new ResizeObserver(resize);observer.observe(mount);resize();setAvailable(true);
  }catch(e){onError('Não foi possível abrir a visualização 3D neste dispositivo. '+(e as Error).message);}
  return()=>{actions.current=undefined;observer?.disconnect();controls?.dispose();geometry?.dispose();material?.dispose();renderer?.dispose();renderer?.forceContextLoss();mount.replaceChildren();};
 },[buffer,onDimensions,onError,downloadPngAs]);
 return <><div className="p3-stl-canvas" ref={host}/>{available&&<><div className="p3-stl-controls"><button type="button" onClick={()=>actions.current?.zoom(.8)}>Aproximar</button><button type="button" onClick={()=>actions.current?.zoom(1.25)}>Afastar</button><button type="button" onClick={()=>actions.current?.reset()}>Restaurar vista</button>{downloadPngAs&&<button type="button" onClick={()=>actions.current?.downloadPng()}>Baixar prévia PNG</button>}</div><p>Arraste para girar. Use dois dedos para aproximar ou os botões acima.</p></>}</>;
}

