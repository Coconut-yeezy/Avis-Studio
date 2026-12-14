import * as THREE from '../vendor/three.module.min.js';

const TAU=Math.PI*2, COUNT=96;
const clamp=(x,min=0,max=1)=>Math.max(min,Math.min(max,x));
const smooth=x=>{x=clamp(x);return x*x*(3-2*x);};

export function createMagicEffects(scene) {
  const geometry=new THREE.BufferGeometry();
  const pos=new Float32Array(COUNT*3), style=new Float32Array(COUNT*3);
  geometry.setAttribute('position',new THREE.BufferAttribute(pos,3).setUsage(THREE.DynamicDrawUsage));
  geometry.setAttribute('glint',new THREE.BufferAttribute(style,3).setUsage(THREE.DynamicDrawUsage));
  const material=new THREE.ShaderMaterial({transparent:true,depthWrite:false,uniforms:{pixelScale:{value:1}},
    vertexShader:`attribute vec3 glint; varying vec3 v; uniform float pixelScale;
      void main(){v=glint;vec4 p=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*p;
      gl_PointSize=max(1.,glint.x*pixelScale/max(1.,-p.z));}`,
    fragmentShader:`varying vec3 v; void main(){vec2 q=abs(gl_PointCoord-.5)*2.;float r=length(q);
      float beam=1.-smoothstep(.23,.43,q.x+q.y*1.65+min(q.x,q.y)*1.65);
      beam=max(beam,1.-smoothstep(.23,.42,q.y+q.x*1.65+min(q.x,q.y)*1.65));
      float rays=pow(max(0.,1.-r),.8)*exp(-11.*min(q.x,q.y));
      float halo=(1.-smoothstep(.10,.98,r))*.43;
      vec3 gold=mix(vec3(.89,.60,.24),vec3(.97,.75,.46),v.z);
      vec3 ink=mix(gold,vec3(1.,.997,.88),max(beam,exp(-12.*r)));
      gl_FragColor=vec4(ink,v.y*clamp(halo+rays*.8+beam*.4,0.,1.));}`});
  const glints=new THREE.Points(geometry,material);
  glints.frustumCulled=false; glints.visible=false; glints.renderOrder=2; scene.add(glints);

  return ({magic, now, origin, h, bottom, center, height, mobile, reduced})=>{
    const light=(now-magic.lightAt)/2350, meteor=(now-magic.meteorAt)/1500;
    glints.visible=magic.active&&(light<1||meteor<1);
    if(!glints.visible) return;
    material.uniforms.pixelScale.value=height*devicePixelRatio*.93;
    let count=0;
    function add(x,y,z,size,alpha,hue) {
      const j=count++*3;
      pos[j]=x+origin.x; pos[j+1]=y+origin.y; pos[j+2]=z+origin.z;
      style[j]=size; style[j+1]=clamp(alpha); style[j+2]=hue;
    }
    if(light<1) {
      const front=reduced?.84:smooth(light*1.48);
      for(let i=0;i<62;i++) {
        const offset=i/61, u=reduced?.14+.76*offset:front-offset*.58;
        if(u<0||u>1) continue;
        const angle=TAU*(u*3.2)+(reduced?0:light*5.1)+magic.turn;
        const radius=(1-u)*h*.47+12, variation=Math.sin(i*2.399)*5;
        const fading=(1-smooth((light-.65)/.35))*(reduced?.76:(1-offset*.70));
        add(center+Math.cos(angle)*(radius+variation),bottom+u*h*1.04+Math.sin(i*2.3)*9,
          -1780+Math.sin(angle)*radius*.59, (i%7===0?56:28)+(1-offset)*23,fading,.28+offset*.57);
      }
      const alpha=smooth((light-.36)/.24)*(1-smooth((light-.75)/.25));
      add(center,bottom+h*1.05,-1770,175,alpha*.86,.58);
    }
    if(meteor<1) {
      const progress=reduced?.54:1-Math.pow(1-meteor,1.8);
      for(let i=0;i<34;i++) {
        const offset=i/33, u=progress-offset*(reduced?.27:.37);
        if(u<0) continue;
        const x=center-u*(mobile?h*.43:h*.62), y=bottom+h*(1.02+.31*Math.sin(u*Math.PI*.61)-.055*u);
        add(x+Math.sin(i*2.1)*4*offset,y+Math.cos(i*2.5)*10*offset,-1740+u*103,
          i===0?153:78*(1-offset)+15,(1-smooth((meteor-.73)/.27))*(1-offset)*.94,.22+offset*.72);
      }
    }
    geometry.setDrawRange(0,count);
    geometry.attributes.position.needsUpdate=true;
    geometry.attributes.glint.needsUpdate=true;
  };
}
