const TAU=Math.PI*2;
const clamp=(x)=>Math.min(1,Math.max(0,x));
const ease=(x)=>{ x=clamp(x); return x*x*(3-2*x); };
const rand=(i)=>{ const x=Math.sin(i*127.1+31.7)*43758.5453; return x-Math.floor(x); };
export const SCATTER_DURATION=4600;
export const SCATTER_STILL_DURATION=2400;
export const RECALL_DURATION=1050;

function naturalSpread(age,reduced,delay) {
  if(age<0||age>=(reduced?SCATTER_STILL_DURATION:SCATTER_DURATION)) return 0;
  if(reduced) return 1;
  const launch=clamp((age-delay)/980);
  const recall=ease((age-2600-delay)/(SCATTER_DURATION-2600-175));
  return (1-Math.pow(1-launch,2.8))*(1-recall);
}

export function scatterAmount(age,reduced,delay,recallAt=Infinity) {
  const natural=naturalSpread(age,reduced,delay);
  if(age<recallAt||natural===0) return natural;
  if(reduced) return 0;
  // Return from the position each star actually reached, even during launch.
  const from=naturalSpread(recallAt,false,delay);
  const returnProgress=ease((age-recallAt)/(RECALL_DURATION-delay*.7));
  return Math.min(natural,from*(1-returnProgress));
}

export function scatterSeeds(n,offset) {
  return Array.from({length:n},(_,i)=>{
    const id=i+offset, phase=rand(id*7+4)*TAU;
    const radius=Math.sqrt(rand(id*7+5)), ring=rand(id*7+6)*TAU;
    return {x:Math.cos(ring)*radius,y:Math.sin(ring)*radius,z:rand(id*7+3),phase,delay:rand(id*7+2)*175};
  });
}
