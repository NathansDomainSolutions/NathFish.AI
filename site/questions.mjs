// Small nearest-neighbor classifier for questions without a generative model.
const examples={
  spot:['where best place fish spot which lake body water go fishing','what time when bite today tomorrow morning evening best hours'],
  schedule:['sun angle sunrise sunset side shore move throughout day afternoon shade light','plan schedule change locations day itinerary'],
  tackle:['best bait lure tackle rig use bring worm corn bobber fish eggs fly spinner jig hook','color colour gold silver copper flash blade bright dark muddy'],
  cast:['technique cast retrieve drift deep bottom shoreline parallel rocks current depth','how often move casts wait stay switch slow fast'],
  cover:['snags snag weeds grass vegetation moss weights stuck avoid bobber'],
  boat:['boat kayak canoe paddle shore launch bring access bank'],
  ice:['ice freezing frozen auger winter safe thaw'],
  fish:['species size fish live catch expect big large length stocked stocking trout stocking dates'],
  weather:['pressure bite wind windy rain forecast weather temperature flow conditions water temp cloudy'],
  tide:['tide high low rising falling ocean tides saltwater'],
  knots:['tie knot line hook palomar fishing knots'],
  release:['release handle catch unhook return trout safely'],
  habits:['why fish feed feeding morning bite dawn insects bugs mosquitoes biology clock']
}
const words=s=>new Set(s.toLowerCase().match(/[a-z]{3,}/g))
const samples=Object.entries(examples).flatMap(([label,lines])=>lines.map(line=>({label,tokens:words(line)})))
export function classify(q){
  if(/stock|species|what (kind of )?fish|how big/.test(q)) return 'fish'
  if(/\bice\b|auger|froze|freez/.test(q)) return 'ice'
  const tokens=words(q)
  let best=0,topic='unknown'
  for(const {label,tokens:sample} of samples){
    let score=0
    for(const t of tokens){
      if(sample.has(t)) score+=Math.log(samples.length/samples.filter(s=>s.tokens.has(t)).length)
    }
    score/=Math.sqrt(sample.size)
    if(score>best){best=score;topic=label}
  }
  return topic
}

export function localAnswer(topic,p,g,nearby,q){
  const b=p.best
  const turns=p.tides.filter(t=>t.date===p.date)
  if(!b && ['spot','schedule','cast','tackle','boat'].includes(topic)) return g.why
  switch(topic){
    case 'spot':return 'Try '+p.spot.name+' from '+g.time+'. '+(b.gust>=18?'Gusts may reach '+b.gust+' mph. Stick to sheltered water.':'The window balances daylight and wind with seasonal conditions.')+' '+(p.stocked?g.season:'')
    case 'schedule':return g.sun+'\n'+g.schedule.map(row=>row.join(' — ')).join('\n')
    case 'tackle':return g.setup+' In bright, clear water start with silver or natural colors. Try copper or gold in stained water. Check bait rules before using anything scented or organic.'
    case 'cast':return /move|wait|long|casts|often/.test(q)?g.move:g.start
    case 'cover':return g.cover
    case 'ice':return g.iceText
    case 'boat':return g.craft+' '+p.spot.access
    case 'fish':
      if(/stock/.test(q) && nearby.length && !/runyon|arkansas|reservoir|lake pueblo/.test(q))
        return 'Pueblo-area trout reports include '+nearby.slice(0,4).map(r=>r.name+' ('+r.date+')').join(', ')+'. Releases may predate the report.'
      return p.spot.species+'. '+(p.spot.stock?g.stocking:'No local stocking feed.')+' '+g.season
    case 'tide':return p.spot.kind!==3?'This is an inland spot. Choose a coastal pin for NOAA tide predictions.':turns.length?turns[0].station+' · '+turns.map(t=>t.type+' '+String(Math.floor(t.minutes/60)).padStart(2,'0')+':'+String(t.minutes%60).padStart(2,'0')).join(', ')+' local time. Avoid spots where a rising tide can cut off your exit.':'No nearby NOAA tide predictions available.'
    case 'weather':return (p.water!=null?'Latest river temperature '+p.water+'°F. ':'Water temperature unavailable. ')+(p.flow!=null?'Flow '+p.flow+' cfs. ':'')+(b?'Forecast air '+b.air+'°F, '+b.wind+' mph wind from the '+b.dir+', gusts '+b.gust+' mph. '+g.pressure:g.why)
    case 'knots':return 'Try a Palomar knot. Pass a doubled loop through the eye, tie a loose overhand knot, then pass the hook through the loop. Wet it, pull both ends slowly and trim the tag. Test the knot before casting.'
    case 'release':return 'Wet your hands first. Keep the fish in the water, support its belly and avoid touching the gills. Use forceps to remove the hook gently. Let it swim away under its own power.'
    case 'habits':return 'Changing light can help predators approach prey. On moving water, insects drifting along current seams offer food without a long chase. Watch for rises before switching to a dry fly. There is no fixed feeding hour.'
    default:return 'I can compare spots, forecast windows, rigs, species, stocking, ice and access. This question needs a conversational model.'
  }
}
