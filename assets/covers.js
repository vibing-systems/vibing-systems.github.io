// Sources: https://github.com/vibesys-playground/vibesys-megakernels/tree/main/baselines
// Each row is [PyTorch eager ms, best non-agent ms, megakernel ms, published speedup].
(() => {
  const tasks = ['Dense', 'MoE', 'W8', 'W4', 'TTS', 'VLA'];
  const chips = [
    ['NVIDIA B300', [[8.077,.893,.489,1.83],[21.7,3.299,1.891,1.74],[27.581,3.033,1.489,2.04],
      [42.925,2.767,1.287,2.15],[35.929,4.498,3.104,1.45],[74.802,9.386,8.092,1.16]]],
    ['AMD MI350X', [[11.1,1.595,.38,4.20],[28.156,4.652,2.019,2.30],[27.839,3.519,1.492,2.36],
      [40.411,3.731,1.588,2.35],[52.376,6.792,6.62,1.03],[105.967,16.682,8.066,2.07]]],
    ['AWS Trainium2', [[415.346,4.56,2.97,1.54],[824.143,32.813,16.183,2.03],[3597.181,12.988,9.058,1.43],
      [33107.379,15.617,6.449,2.42],[600.519,35.612,26.577,1.34],[1205.027,38.4,27.074,1.42]]],
  ];
  const repeat = (n, fn) => Array.from({ length: n }, (_, i) => fn(i)).join('');
  const rect = (x,y,w,h,cls) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" class="${cls}"/>`;
  const text = (x,y,str,anchor='middle',cls='') =>
    `<text x="${x}" y="${y}" text-anchor="${anchor}" class="${cls}">${str}</text>`;
  const rule = (x,y,w,cls='gridline') => `<path class="${cls}" d="M${x} ${y}h${w}"/>`;
  // Compare like for like. The aggregate covers six workloads on each chip.
  function comparison(key, heading, rows) {
    const host = document.querySelector(`[data-cover="${key}"]`);
    if (!host) return;
    const max = Math.max(...rows.map(r => r[1]));
    host.innerHTML = `<svg viewBox="0 0 310 146">
      ${text(16, 23, heading, 'start', 'heading')}
      ${rows.map(([name,ratio,display],i) => {
        const y = 50 + i * 34;
        return text(16,y+5,name,'start') +
          rect(132,y-6,105,12,'track-bg') + rect(132,y-6,105*ratio/max,12,'winner') +
          text(295,y+5,display,'end','winner');
      }).join('')}</svg>`;
  }
  comparison('results', 'Geomean speedup vs. best baseline', [
    ['B300',1.69,'1.69×'], ['MI350X',2.2,'2.20×'], ['Trainium2',1.65,'1.65×'],
  ]);
  comparison('idea','Code editing · speedup vs. vLLM', [
    ['vLLM',1,'1×'], ['vLLM + EAGLE-3',3,'≈3×'], ['VibeServe',5.95,'5.95×'],
  ]);

  const charts = [...document.querySelectorAll('.mk-chart')];
  if (!charts.length) return;
  const speed = n => n.toFixed(2)+'×';
  function results() {
    return '<div class="mk-key"><span>Best non-agent baseline</span><span>VibeSys</span></div>' +
      chips.map(([chip,rows],i) => {
        const max = i===2 ? 4 : 2;
        const height = v => 115*Math.log10(v)/max;
        return `<section><strong>${chip}</strong>
          <svg viewBox="0 0 520 183" role="img" aria-label="${chip}, speedup over the best non-agent baseline. ${rows.map((r,j)=>tasks[j]+' '+speed(r[3])).join(', ')}">
          ${repeat(max+1,k=>rule(48,149-k*115/max,470,k?'gridline':'reference')+text(43,154-k*115/max,['1×','10×','100×','1k×','10k×'][k],'end'))}
          ${rows.map(([eager,base,agent,ratio],j)=>{
            const x=87+78*j, a=height(eager/base), b=height(eager/agent);
            return `<g><title>${tasks[j]} · eager ${eager} ms · baseline ${base} ms · VibeSys ${agent} ms</title>`+
              rect(x-25,149-a,23,a,'base grow')+rect(x+2,149-b,23,b,'winner grow')+
              text(x,140-b,speed(ratio),'middle','result')+text(x,173,tasks[j])+'</g>';
          }).join('')}</svg></section>`;
      }).join('');
  }

  // Approximate positions transcribed from Fig. 3 of the post (920 px wide).
  // Preserve the plotted endpoints, which differ from the final regrades in Fig. 1.
  const traces = [
    ['Qwen3-0.6B',1.83,.49,65,185,110,[77,212,159,187,172,144,189,132,203,115,250,112,260,105,321,102,338,98,345,96,367,94,406,93],[89,208,117,138,353,93],['Stream weights evenly across SMs','Widen attention and reduce barrier costs','Prefetch the next phase with TMA']],
    ['Qwen3-30B-A3B',1.73,1.91,517,177,116,[535,214,552,190,569,179,575,171,586,158,597,156,601,128,644,125,678,124,683,114,708,110,712,105,742,103,761,102,772,99,797,95,829,94,852,93,874,93],[301,96,362,92],['Compute RoPE once per launch','Reduce grid synchronization','Run one block per SM without register spills']],
    ['Gemma 3 · W8',2.03,1.49,65,450,104,[93,415,177,381,191,367,229,364,242,359,289,353,302,348,348,346,360,346,375,345,394,345,400,343,410,342],[],['Stream weights evenly across SMs','Distribute attention over 32 blocks','Run gate and up projections on tensor cores']],
    ['Gemma 3 · W4',2.13,1.30,517,452,98,[532,450,542,431,552,417,569,414,585,412,643,379,730,371,750,369,768,368,774,362,780,359,786,350,801,345,805,342,840,342],[69,381,191,372,221,342],['Distribute attention over 32 blocks','Speed up 4-bit matrix-vector products','Merge gate, up and down projections']],
    ['CSM-1B',1.45,3.11,65,658,151,[85,691,131,686,152,623,196,617,234,611,287,609,335,607,347,603,372,595,389,592,422,590],[68,670],['Reduce barrier costs','Load output weights earlier','Stage weights in shared memory']],
    ['π0.5',1.15,8.16,517,627,217,[559,663,608,658,621,654,641,642,677,619,714,615,733,610,783,605,788,599,837,597,843,595,870,595],[226,606,360,594],['Distribute attention over 143 blocks','Pre-scale BF16 activations','Prefetch into L2 one phase ahead']],
  ];
  function trajectories() {
    return '<div class="mk-traces">'+traces.map(([name,gain,ms,x0,y0,unit,points,others,notes],i)=>{
      const x=v=>36+v*264/393;
      const top=Math.max(1.25,Math.ceil(gain*4)/4);
      const lo=Math.min(.75,Math.floor((1+(y0-points[1])/unit)*4)/4);
      const y=v=>122-(v-lo)*100/(top-lo);
      let d='', dots='';
      for(let j=0;j<points.length;j+=2){
        const a=x(points[j]-x0), b=y(1+(y0-points[j+1])/unit);
        d+=j ? `H${a}V${b}` : `M${a} ${b}`;
        dots+=`<circle cx="${a}" cy="${b}" r="2.3" class="winner"/>`;
      }
      return `<section><strong>${tasks[i]} · ${name}</strong><span>${speed(gain)} · ${ms.toFixed(2)} ms</span>
        <svg viewBox="0 0 308 153" role="img" aria-label="${name} reached ${speed(gain)} the baseline over five hours">
        ${[lo,1,top].map(v=>rule(36,y(v),264,v===1?'reference':'gridline')+text(31,y(v)+4,v+'×','end')).join('')}
        ${repeat(6,k=>text(36+k*52.8,144,k+'h'))}
        ${repeat(others.length/2,k=>`<circle class="candidate" cx="${x(others[k*2])}" cy="${y(1+(y0-others[k*2+1])/unit)}" r="2"/>`)}
        <g class="reveal"><path class="climb" d="${d}H287"/>${dots}</g></svg>
        <p>${notes.join(' · ')}</p></section>`;
    }).join('')+'</div><small>Points reconstructed from the <a href="img/trajectories.png">original figure</a>. Times are approximate.</small>';
  }
  function bars(title,rows,max,unit) {
    return `<section><strong>${title}</strong>`+rows.map(([label,value,cls])=>
      `<div class="mk-bar"><span>${label}</span><div><i class="${cls} grow" style="width:${100*value/max}%"></i></div><b>${unit==='×'?speed(value):value+' s'}</b></div>`).join('')+'</section>';
  }
  const draws = {
    results, trajectories,
    failures: () => bars('a · Waypoint-1.5-1B · relative to each chip’s best baseline', [
      ['NVIDIA B300',.92,'winner'],['AMD MI350X',1.02,'winner'],['AWS Trainium2',.77,'winner']
    ],1.02,'×') + bars('b · DeepSeek-V4.1-Flash · 4 × GB300', [
      ['sgl-nvidia-mega',1,'base'],['Stock SGLang',.76,'base'],['VibeSys',.25,'winner']
    ],1.02,'×'),
    murmur: () => [['Speech encoders',16.1,10.1,'1.59'],['Speaker diarization',10.4,4.7,'2.21']].map(([task,a,b,r])=>
      bars(task+' · '+r+'× faster',[['Murmur',a,'base'],['VibeSys',b,'winner']],16.1,'s')).join(''),
  };
  const observer = new IntersectionObserver(entries => {
    for(const {target,isIntersecting} of entries) if(isIntersecting){
      target.classList.add('played');
      observer.unobserve(target);
    }
  },{threshold:.12});
  for(const host of charts){
    host.innerHTML=draws[host.dataset.figure]();
    observer.observe(host);
  }
})();
