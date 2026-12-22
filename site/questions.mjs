import {clock,dateLabel} from './guide.mjs'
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
const filler=/^(what|the|how|and|should|use|you|for|are|with|does|can|there|this|that|not|any)$/
const words=s=>new Set((s.toLowerCase().match(/[a-z]{3,}/g)||[]).filter(w=>!filler.test(w)))
const samples=Object.entries(examples).flatMap(([label,lines])=>lines.map(line=>({label,tokens:words(line)})))
export function classify(q){
  if(/\bwhy (is|this|that|the|no)\b.*\b(time|window|score|hours?)\b|\bscored?\b|breakdown/i.test(q)) return 'why'
  if(/stock|species|what (kind of )?fish|how big/.test(q)) return 'fish'
  if(/\bice\b|auger|froze|freez/.test(q)) return 'ice'
  if(/(wind|gust|storm|lightning).*(safe|danger|risk)|(safe|danger|risk).*(wind|gust|storm|lightning)/i.test(q)) return 'safety'
  if(/\bwhere\b.*\bcast\b/i.test(q)) return 'cast'
  if(/\bhow\b.*\bcatch\b|\bbiting on\b/i.test(q)) return 'tackle'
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

// Daylight extremes for the planned day, and whether they deserve a safety check.
export function hazards(p){
  const light=p.rows.filter(r=>r.hour*60+30>=p.dawn-60 && r.hour*60+30<=p.dusk+60),rows=light.length?light:p.rows
  const wind=Math.max(...rows.map(r=>r.wind)),gust=Math.max(...rows.map(r=>r.gust)),low=Math.min(...rows.map(r=>r.air))
  const storm=rows.some(r=>r.code>=95)
  return {wind,gust,low,storm,cold:p.ice>0||low<=40,windy:wind>=15||gust>=20||storm}
}

const tips={
  knots:'Try a Palomar knot. Pass a doubled loop through the eye, tie a loose overhand knot, then pass the hook through the loop. Wet it, pull both ends slowly and trim the tag. Test the knot before casting.',
  release:'Wet your hands first. Keep the fish in the water, support its belly and avoid touching the gills. Use forceps to remove the hook gently. Let it swim away under its own power.',
  habits:'Changing light can help predators approach prey. On moving water, insects drifting along current seams offer food without a long chase. Watch for rises before switching to a dry fly. There is no fixed feeding hour.'
}
const time=m=>clock(Math.floor(m/60)).replace(' ',':'+String(m%60).padStart(2,'0')+' ')
const signed=n=>(n>0?'+':'−')+Math.abs(n)

// Returns plain text, or {title, rows: [label, text], table} for the app to lay out.
export function localAnswer(topic,p,g,nearby,q,{fish,score,parts=[]}={}){
  if(tips[topic]) return tips[topic]
  const b=p.best,s=p.spot,date=dateLabel(p.date),at=' · '+s.name+', '+date
  const answer=(title,rows,table)=>({title,rows,table})
  const sky=b && b.air+'°F, wind '+b.dir+' '+b.wind+' mph, gusts '+b.gust+' mph, '+b.rain+'% chance of rain.'
  const risk=hazards(p)
  if(!b && ['spot','schedule','cast','unknown'].includes(topic)) return answer('No good window'+at,[['Why',g.why]])
  switch(topic){
    case 'why':{
      if(!b){
        const limits=[risk.storm&&'thunderstorms',risk.gust>=35&&'gusts up to '+risk.gust+' mph',risk.wind>=25&&'wind up to '+risk.wind+' mph'].filter(Boolean)
        return answer('No good window'+at,[['Why',g.why],...limits.length?[['Hours ruled out by',limits.join(', ')+'.']]:[]])
      }
      const rest=p.rows.filter(r=>r.score>=0 && (r.hour<b.hour || r.hour>=b.end))
      return answer(g.time+' scores '+score+at,[['Conditions',sky],['What it means',g.why],
        ...rest.length?[['Compared with','The other fishable hours average '+Math.round(rest.reduce((n,r)=>n+r.score,0)/rest.length)+'.']]:[],
        ['Score breakdown','Average of both hours. It compares conditions and is not a chance of catching fish.']],
        [...parts.map(([name,n],i)=>[name,i?signed(n):String(n)]),['Score',String(score)]])
    }
    case 'spot':return answer(g.time+at,[['Conditions',sky+(b.gust>=18?' Stick to sheltered water.':'')],['Start here',g.start],['Season',g.season]])
    case 'schedule':return answer('Plan for the day'+at,[...g.schedule,['Sun',g.sun]])
    case 'tackle':return answer((/^any/i.test(fish||'any')?'Bait and rig':fish+' rig')+at,[
      ...b?[['Best time',g.time]]:[['Hold off',g.why]],[b?'Rig':'When conditions improve',g.setup],...b?[['Retrieve',g.move]]:[],['Avoid snags',g.cover],
      ['Rules',/artificial|bait/i.test(s.access)?s.access:'Check local bait rules before using anything scented or organic.']])
    case 'cast':return answer('Where to cast'+at,[['Start here',g.start],['When to move',g.move],['Weeds and snags',g.cover]])
    case 'cover':return answer('Weeds and snags · '+s.name,[['Cover',g.cover],['Rig',g.setup]])
    case 'ice':case 'safety':return answer('Safety check'+at,[
      ...topic==='ice'||p.ice>0?[['Ice',g.iceText]]:[],
      ['Wind','Up to '+risk.wind+' mph with gusts to '+risk.gust+' mph in daylight. '+(risk.gust>=35||risk.wind>=25?'That is too strong, so the guide rules those hours out.':risk.windy?'Fish a sheltered bank and stay off open water.':'Manageable from shore.')],
      ...risk.storm?[['Storms','Thunderstorms are in the forecast. Leave the water at the first thunder.']]:[],
      ...risk.cold?[['Cold','Air as low as '+risk.low+'°F in daylight. Wear layers, bring dry clothes and tell someone your plan. Falling into cold water can be deadly within minutes.']]:[],
      ['Boat or bank',g.craft]])
    case 'boat':return answer('Boat or bank'+at,[['Boat or bank',g.craft],['Access',s.access]])
    case 'fish':
      if(/stock/.test(q)){
        if(s.state!=='CO') return answer('Stocking · '+s.name,[['No report on file','NathFish only loads Colorado’s trout report. Your state fish and wildlife agency publishes its own stocking list.']])
        const others=nearby.filter((r,i)=>r.name!==s.stock && nearby.findIndex(x=>x.name===r.name)===i).slice(0,4)
        return answer('Recent stocking · '+s.name,[['This water',g.stocking],
          ...others.length?[['Other Colorado waters',others.map(r=>r.name+' ('+dateLabel(r.date)+')').join(', ')+'.']]:[],
          ...fish && !/trout|^any/i.test(fish)?[['About '+fish.toLowerCase(),'This report only covers catchable trout.']]:[],
          ['What to expect',g.season]])
      }
      return answer('Fish · '+s.name,[['Species',s.species],...s.size?[['Size',s.size]]:[],['Season',g.season],...s.state==='CO'?[['Stocking',g.stocking]]:[]])
    case 'tide':{
      const turns=p.tides.filter(t=>t.date===p.date)
      if(s.kind!==3) return 'This is an inland spot. Choose a coastal pin for NOAA tide predictions.'
      return turns.length?answer('Tides at '+turns[0].station+', '+date,[...turns.map(t=>[t.type==='H'?'High':'Low',time(t.minutes)+' · '+(Math.round(t.feet*10)/10+0).toFixed(1)+' ft']),['Safety','Avoid spots where a rising tide can cut off your exit.']]):'No nearby NOAA tide predictions available.'
    }
    case 'weather':return answer('Conditions'+at,[b?[g.time,sky]:['Hold off',g.why],...g.pressure?[['Pressure',g.pressure]]:[],
      ...p.water!=null?[['River temperature',p.water+'°F']]:[],...p.flow!=null?[['River flow',p.flow+' cfs']]:[]])
    default:return answer('Your plan'+at,[['Not sure about that one','Here is what the live data says for this trip.'],['Best time',g.time+'. '+sky],['Start here',g.start],['Rig',g.setup]])
  }
}

// Answers that hold anywhere, for visitors who have not picked a water yet.
export function generalAnswer(topic,q,month,stock){
  if(tips[topic]) return tips[topic]
  const cold=month<3||month>10
  switch(topic){
    case 'fish':
      if(/stock/.test(q) && stock) return 'Latest Colorado trout stocking: '+stock.reports.slice(0,5).map(r=>r.name+' ('+r.date+')').join(', ')+'. Other states publish their own reports.'
      return 'It depends on the water. Your state fish and wildlife agency lists species for most public lakes and rivers.'
    case 'tackle':case 'cast':return cold?'In cold water, go small and slow. For trout, try a size 18–22 midge or a 1/16 oz jig. For bass, crawl a small jig along the bottom and pause often.':'For trout, try a 1/16 oz spinner or a small nymph under a float. For bass, rig a 3-inch soft worm weedless near cover. Where bait is legal, a worm under a float catches almost anything.'
    case 'ice':return 'We can’t judge ice from here. Ice thickness changes across a single lake. Check with a local shop or agency, test as you go and stay off if you have any doubt.'
    case 'why':return 'Every score starts from the same number, then moves with light, cloud, air and water temperature, wind, rain, ice risk, stocking and tide. Pick a water to see its breakdown.'
    case 'safety':return 'Stay off open water in wind over about 15 mph or gusts over 20. Leave at the first thunder. In cold weather, wear layers and never fish icy banks alone.'
    case 'tide':return 'Moving water usually fishes better than slack water. Pick a coastal spot on the map to see its NOAA tide times.'
    case 'spot':case 'schedule':case 'weather':return cold?'In the cold months, late morning to mid-afternoon is often best because the water has had time to warm.':'The first two hours of daylight and the last two before dark are usually best. Cloudy days can stretch both.'
    default:return 'I can help with timing, bait, casting, knots, ice and handling fish. For anything else, connect AI.'
  }
}
