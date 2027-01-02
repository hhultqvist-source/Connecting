const http = require("http");
const fs = require("fs");
const path = require("path");
const os = require("os");
const { execFile } = require("child_process");
const ffmpegPath = require("ffmpeg-static");

const port = process.env.PORT || 3000;
const root = __dirname;

async function handleClaude(req,res){
  const key = process.env.CLAUDE_API_KEY;
  if (!key) {
    res.writeHead(503,{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"});
    return res.end(JSON.stringify({message:"AI service is not configured on the server."}));
  }

  let raw="";
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 8 * 1024 * 1024) {
      res.writeHead(413,{"Content-Type":"application/json; charset=utf-8"});
      return res.end(JSON.stringify({message:"Request too large."}));
    }
  }

  let body;
  try { body = JSON.parse(raw || "{}"); }
  catch {
    res.writeHead(400,{"Content-Type":"application/json; charset=utf-8"});
    return res.end(JSON.stringify({message:"Invalid JSON."}));
  }

  const system = String(body.system || "").slice(0,20000);
  const content = Array.isArray(body.content)
    ? body.content
    : String(body.content || "").slice(0,30000);
  const maxTokens = Math.max(64, Math.min(Number(body.maxTokens) || 1024, 4096));
  if (!content || (Array.isArray(content) && content.length === 0)) {
    res.writeHead(400,{"Content-Type":"application/json; charset=utf-8"});
    return res.end(JSON.stringify({message:"Missing content."}));
  }

  try {
    const upstream = await fetch("https://api.anthropic.com/v1/messages",{
      method:"POST",
      headers:{
        "x-api-key":key,
        "anthropic-version":"2023-06-01",
        "content-type":"application/json"
      },
      body:JSON.stringify({
        model:process.env.CLAUDE_MODEL || "claude-sonnet-5-5",
        max_tokens:maxTokens,
        system,
        messages:[{role:"user",content}]
      })
    });

    const data = await upstream.json().catch(()=>({}));
    if (!upstream.ok) {
      res.writeHead(upstream.status,{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"});
      return res.end(JSON.stringify({message:data?.error?.message || "AI request failed."}));
    }

    const text = Array.isArray(data.content)
      ? data.content.filter(x=>x && x.type==="text").map(x=>x.text || "").join("").trim()
      : "";

    res.writeHead(200,{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"});
    return res.end(JSON.stringify({text}));
  } catch (err) {
    res.writeHead(502,{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"});
    return res.end(JSON.stringify({message:"AI service could not be reached."}));
  }
}



function elevenVoiceId(language,voice){
  if(voice==="indianEnglish") return "WtIqwF5CWCkaZSGmvsm1";
  if(voice==="french") return "o86w79lw8Y208S2HjL2M";
  if(voice==="goliath") return "K4hJT711dlhBNLYz7I6D";
  if(voice==="character") return "ZaovTqhD16YvmEG2nDUD";
  if(voice==="henrik") return "zU68sM74Du1jMAfSIcft";
  if(voice==="custom") return "qRRCpZ9846Z3NiCRzdQ5";
  if(language==="Norwegian"||language==="Trønder") return "i4PEHCSo27zMoz3IwmXu";
  if(language==="Australian English") return "3SOrxltxqNuTjNq7kb0T";
  if(language==="English") return "IjcOp0ob3Kk57Dl2uzA0";
  if(language==="Thai") return "3SQTl9c6zS9vh1r8maCI";
  return process.env.ELEVENLABS_VOICE_ID || "JBFqnCBsd6RMkjVDRZzb";
}

function tronderSpeechText(text){
  const words={jeg:"æ",ikke:"itj",hva:"ka",hvorfor:"koffor",hvordan:"koss",hvem:"kæm",mener:"meine"};
  return text.replace(/https?:\/\/\S+|(?<![\p{L}\p{N}@_.-])(?:jeg|ikke|hva|hvorfor|hvordan|hvem|mener)(?![\p{L}\p{N}@_-])/giu,word=>{
    const dialect=words[word.toLowerCase()];
    if(!dialect)return word;
    if(word===word.toUpperCase())return dialect.toUpperCase();
    return word[0]===word[0].toUpperCase()?dialect[0].toUpperCase()+dialect.slice(1):dialect;
  });
}
function elevenSpeechRequest(text,language,voice){
  if(language==="Norwegian"&&voice==="tronder")text=tronderSpeechText(text);
  if(language==="Swahili") return {text,model_id:"eleven_v3",language_code:"sw"};
  if(language==="Thai") return {text,model_id:"eleven_v3",language_code:"th"};
  if(language==="Australian English" && (!voice || voice==="standard")) return {text,model_id:"eleven_v4",language_code:"en"};
  if(language==="Japanese") return {text,model_id:"eleven_v3",language_code:"ja"};
  if(language==="Norwegian"||language==="Trønder") return {text,model_id:"eleven_flash_v2_5",language_code:"no"};
  return {text,model_id:"eleven_multilingual_v2"};
}

const speechLanguages=new Map(Object.entries({
  Swedish:"sv",English:"en","Australian English":"en",Norwegian:"no","Trønder":"no",Russian:"ru",French:"fr",
  Ukrainian:"uk",Danish:"da",Finnish:"fi",German:"de",Spanish:"es",Icelandic:"is",
  Portuguese:"pt",Italian:"it",Polish:"pl",Estonian:"et",Latvian:"lv",Lithuanian:"lt",
  Georgian:"ka",Armenian:"hy",Thai:"th",Hindi:"hi",Swahili:"sw",Japanese:"ja"
}));

// Spoken forms only: keep the translator's spelling and grammar in the UI.
const tronderPronunciation = new Map(Object.entries({
  mann:"mænnj", mannj:"mænnj", mænn:"mænnj",
  ball:"ballj", ballan:"balljan", fjellan:"fjelljan",
  hund:"honnj", hundan:"honnjan", ull:"ollj",
  redd:"reddj", svett:"svettj", sveitt:"svettj",
  kveld:"kvellj", kvell:"kvellj", kvelden:"kvelljn",
  vann:"vannj", fjell:"fjellj", all:"allj", snill:"snillj",
  full:"fullj", gull:"gullj", tull:"tullj", vill:"villj", kald:"kallj",
  land:"lannj", sand:"sannj", tann:"tannj", venn:"vennj", munn:"munnj",
  hunden:"honnjn", mannen:"mænnjn", ballen:"balljn"
}));

function pronounceTronder(text){
  // Skip addresses, URLs and handles; never rewrite parts of compound words.
  return text.replace(/(?:https?:\/\/|www\.)\S+|\S+@\S+|[#@][\p{L}\p{N}_]+|[\p{L}\p{M}\p{N}_-]+(?:\.[\p{L}\p{N}_-]+)*/giu,word=>{
    const spoken=tronderPronunciation.get(word.toLowerCase());
    if(!spoken)return word;
    if(word===word.toUpperCase())return spoken.toUpperCase();
    return word[0]===word[0].toUpperCase()?spoken[0].toUpperCase()+spoken.slice(1):spoken;
  });
}

async function generateSpeech(key,voiceId,text,language,voice){
  if(language==="Trønder")text=pronounceTronder(text);
  async function request(payload,speaker=voiceId){
    const upstream=await fetch("https://api.elevenlabs.io/v1/text-to-speech/"+encodeURIComponent(speaker)+"?output_format=mp3_44100_128",{
      method:"POST",headers:{"xi-api-key":key,"content-type":"application/json","accept":"audio/mpeg"},
      body:JSON.stringify(payload),signal:AbortSignal.timeout(60000)
    });
    const audio=upstream.ok ? Buffer.from(await upstream.arrayBuffer()) : null;
    if(upstream.ok && !audio.length)throw Error("Empty speech response");
    return {upstream,audio,model:payload.model_id};
  }
  if(language==="Trønder" && voice==="henrik"){
    // Profile C: keep the Norwegian accent and timing, blend in Henrik's intonation.
    const source=await request(elevenSpeechRequest(text,language,"standard"),elevenVoiceId(language,"standard"));
    if(!source.upstream.ok)return source;
    const model="eleven_voice_changer_v2";
    const form=new FormData();
    form.append("audio",new Blob([source.audio],{type:"audio/mpeg"}),"source.mp3");
    form.append("model_id",model);
    form.append("accent_strength","0");
    form.append("melody_strength","0.55");
    form.append("cadence_strength","0");
    const upstream=await fetch("https://api.elevenlabs.io/v1/speech-to-speech/"+encodeURIComponent(voiceId),{
      method:"POST",headers:{"xi-api-key":key},body:form,signal:AbortSignal.timeout(90000)
    });
    const audio=upstream.ok ? Buffer.from(await upstream.arrayBuffer()) : null;
    if(upstream.ok && !audio.length)throw Error("Empty converted speech");
    return {upstream,audio,model};
  }
  if(voice==="henrik"){
    try{
      const result=await request({text,model_id:"eleven_v4",language_code:speechLanguages.get(language)});
      const {upstream}=result;
      // Switching models cannot fix a bad key or a rate limit.
      if(upstream.ok || [401,429].includes(upstream.status))return result;
      await upstream.body?.cancel();
    }catch{
      // Retry the complete text once with the previous model on transport failure.
    }
  }
  return request(elevenSpeechRequest(text,language,voice));
}

// Keep the exact take for video, bounded in memory and never written to the archive.
const songs=new Map();
const songStyles=new Set(["Ballad","Pop","Rock","Country"]);
let singing=false, songStarts=[];
async function sing(key,body,res){
  const fail=(status,message)=>{
    res.writeHead(status,{"Content-Type":"application/json","Cache-Control":"no-store"});
    res.end(JSON.stringify({message}));
  };
  const lyrics=String(body.text||"").trim();
  if(lyrics.length>240)return fail(400,"Henrik Sing: use up to 240 characters.");
  if(!songStyles.has(body.style)||!speechLanguages.has(body.language))return fail(400,"Choose a music style and language.");
  const now=Date.now();
  songStarts=songStarts.filter(t=>now-t<3600000);
  if(singing||songStarts.length>=10)return fail(429,"Song service busy or hourly limit reached. Try later.");
  singing=true;
  songStarts.push(now);
  let stage="compose";
  try{
    const chunk={
      text:"[Verse]\n"+lyrics,
      duration_ms:Math.min(40000,Math.max(10000,Math.ceil(lyrics.length/6+2)*1000)),
      positive_styles:["solo male vocal","a cappella","clear melodic "+body.style+" singing",body.language==="Trønder"?"Norwegian vocals":body.language+" vocals","dry close microphone"],
      negative_styles:["instruments","backing vocals","spoken word","reverb"]
    };
    const headers={"xi-api-key":key,accept:"audio/mpeg"};
    const music=await fetch("https://api.elevenlabs.io/v1/music",{
      method:"POST",headers:{...headers,"content-type":"application/json"},
      body:JSON.stringify({model_id:"music_v2_5",composition_plan:{chunks:[chunk]}}),
      signal:AbortSignal.timeout(120000)
    });
    if(!music.ok){
      console.warn("Song composition status",music.status);
      await music.body?.cancel();
      return fail(502,"Could not compose the song. Try a shorter original message.");
    }
    const source=await music.blob();
    if(!source.size)throw Error();
    stage="convert";
    const form=new FormData();
    form.append("audio",source,"song.mp3");
    form.append("model_id","eleven_voice_changer_v2");
    form.append("voice_changer_mode","singing");
    const result=await fetch("https://api.elevenlabs.io/v1/speech-to-speech/"+elevenVoiceId(body.language,"henrik"),{
      method:"POST",headers,body:form,signal:AbortSignal.timeout(90000)
    });
    if(!result.ok){await result.body?.cancel();throw Error();}
    const audio=Buffer.from(await result.arrayBuffer());
    if(!audio.length)throw Error();
    const id=require("crypto").randomUUID();
    songs.set(id,audio);
    setTimeout(()=>songs.delete(id),30*60*1000).unref();
    res.writeHead(200,{"X-Song-Id":id,"Content-Type":"audio/mpeg","Cache-Control":"no-store"});
    res.end(audio);
  }catch{
    fail(502,stage==="compose"?"Song creation failed. Please try again.":"Could not convert the song to Henrik’s voice.");
  }finally{singing=false;}
}

async function handleTTS(req,res){
  const key=process.env.ELEVENLABS_API_KEY;
  if(!key){ res.writeHead(503,{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"}); return res.end(JSON.stringify({message:"Voice service is not configured."})); }
  let raw="";
  for await(const chunk of req){ raw+=chunk; if(raw.length>256000){ res.writeHead(413,{"Content-Type":"application/json"}); return res.end(JSON.stringify({message:"Text is too long."})); } }
  let body; try{ body=JSON.parse(raw||"{}"); }catch{ res.writeHead(400,{"Content-Type":"application/json"}); return res.end(JSON.stringify({message:"Invalid JSON."})); }
  const text=String(body.text||"").trim().slice(0,12000);
  const language=String(body.language||"");
  if(!text){ res.writeHead(400,{"Content-Type":"application/json"}); return res.end(JSON.stringify({message:"Missing text."})); }
  // ElevenLabs' multilingual model speaks the supplied target-language text directly.
  if(body.voice==="henrikSing")return sing(key,body,res);
  const requestedVoice=String(body.voice||"standard");
  const voiceId=elevenVoiceId(language,requestedVoice);
  try{
    const {upstream,audio,model}=await generateSpeech(key,voiceId,text,language,requestedVoice);
    if(!upstream.ok){ const err=await upstream.text().catch(()=>""); res.writeHead(upstream.status,{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"}); return res.end(JSON.stringify({message:"Voice generation failed.",detail:err.slice(0,300)})); }
    res.writeHead(200,{"X-Speech-Model":model,"Content-Type":"audio/mpeg","Content-Length":audio.length,"Cache-Control":"no-store"}); return res.end(audio);
  }catch(err){ res.writeHead(502,{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"}); return res.end(JSON.stringify({message:"Voice service could not be reached."})); }
}

function voiceVideoFilter(videoDuration){
  return [
    "[0:v]delogo=x=38:y=496:w=180:h=172,delogo=x=502:y=496:w=180:h=172,fps=30,format=yuv420p[background]",
    `[1:a]apad=whole_dur=${videoDuration},asplit=2[audio][visual]`,
    "[visual]aformat=channel_layouts=mono,volume=2,showwaves=s=168x144:r=30:mode=cline:colors=0x3F86FF:scale=sqrt:draw=full,format=rgba,colorkey=black:0.01:0,split=2[left][rightSource]",
    "[rightSource]hflip[right]",
    "[background][left]overlay=x=48:y=510:eof_action=pass:shortest=0[leftOverlaid]",
    "[leftOverlaid][right]overlay=x=504:y=510:eof_action=pass:shortest=0,format=yuv420p[video]"
  ].join(";");
}

async function handleVoiceVideo(req,res){
  const key=process.env.ELEVENLABS_API_KEY;
  if(!key){ res.writeHead(503,{"Content-Type":"application/json"}); return res.end(JSON.stringify({message:"Voice service is not configured."})); }
  let raw=""; for await(const chunk of req){ raw+=chunk; if(raw.length>256000){res.writeHead(413);return res.end();} }
  let body; try{body=JSON.parse(raw||"{}");}catch{res.writeHead(400,{"Content-Type":"application/json"});return res.end(JSON.stringify({message:"Invalid JSON."}));}
  const text=String(body.text||"").trim().slice(0,12000), language=String(body.language||"");
  if(!text){res.writeHead(400,{"Content-Type":"application/json"});return res.end(JSON.stringify({message:"Missing text."}));}
  const id=Date.now()+"-"+Math.random().toString(36).slice(2), mp3=path.join(os.tmpdir(),id+".mp3"), mp4=path.join(os.tmpdir(),id+".mp4");
  try{
    const requestedVoice=String(body.voice||"henrik");
    let audio,model;
    if(requestedVoice==="henrikSing"){
      audio=songs.get(body.songId);
      if(!audio){res.writeHead(410,{"Content-Type":"application/json"});return res.end(JSON.stringify({message:"Song expired. Tap Listen again."}));}
      model="henrikSing";
    }else{
      const speech=await generateSpeech(key,elevenVoiceId(language,requestedVoice),text,language,requestedVoice);
      if(!speech.upstream.ok)throw new Error("Voice generation failed.");
      ({audio,model}=speech);
    }
    fs.writeFileSync(mp3,audio);
    const artwork=path.join(root,"voice-video-bg.png");
    // Explicit audio duration prevents low-fps buffering from adding a silent tail.
    const duration=await new Promise((resolve,reject)=>execFile(ffmpegPath,["-hide_banner","-threads","1","-i",mp3,"-f","null","-"],{timeout:30000},(e,stdout,stderr)=>{
      const match=String(stderr).match(/Duration: (\d+):(\d+):(\d+\.\d+)/);
      if(e || !match) return reject(e || new Error("Could not read voice duration."));
      resolve(String(Number(match[1])*3600+Number(match[2])*60+Number(match[3])));
    }));
    // Keep the image track at least as long as the complete audio, including encoder padding.
    const videoDuration=String(Math.ceil(Number(duration)+0.05));
    await new Promise((resolve,reject)=>execFile(ffmpegPath,["-hide_banner","-loglevel","error","-nostats","-y","-threads","1","-loop","1","-framerate","1","-i",artwork,"-i",mp3,"-filter_threads","1","-filter_complex_threads","1","-filter_complex",voiceVideoFilter(videoDuration),"-map","[video]","-map","[audio]","-r","30","-c:v","libx264","-threads","2","-preset","veryfast","-tune","stillimage","-profile:v","baseline","-level:v","3.1","-bf","0","-g","60","-pix_fmt","yuv420p","-c:a","aac","-b:a","128k","-t",videoDuration,"-video_track_timescale","90000","-movflags","+faststart",mp4],{timeout:120000,maxBuffer:1024*1024},(e,stdout,stderr)=>{if(e){console.error("voice-video ffmpeg:",stderr||e.message);reject(e)}else resolve()}));
    const video=fs.readFileSync(mp4);
    console.info("voice-video generated",JSON.stringify({audioSeconds:Number(duration),videoSeconds:Number(videoDuration),fps:30,animated:true,bytes:video.length}));
    res.writeHead(200,{"X-Speech-Model":model,"Content-Type":"video/mp4","Content-Length":video.length,"Content-Disposition":"attachment; filename=\"incoming-voice-message.mp4\"","Cache-Control":"no-store"});
    res.end(video);
  }catch(e){console.error("voice-video error:",JSON.stringify({message:e?.message,code:e?.code,signal:e?.signal,killed:e?.killed}));res.writeHead(502,{"Content-Type":"application/json","Cache-Control":"no-store"});res.end(JSON.stringify({message:"Could not create voice video."}));}
  finally{try{fs.unlinkSync(mp3)}catch{} try{fs.unlinkSync(mp4)}catch{}}
}

const types = {
  ".html":"text/html; charset=utf-8",
  ".js":"text/javascript; charset=utf-8",
  ".css":"text/css; charset=utf-8",
  ".json":"application/json; charset=utf-8",
  ".png":"image/png",
  ".svg":"image/svg+xml",
  ".ico":"image/x-icon",
  ".webmanifest":"application/manifest+json"
};

let transcriptionsInFlight=0;
async function transcribeRecording(req,res){
  const reply=(code,obj)=>{res.writeHead(code,{"Content-Type":"application/json","Cache-Control":"no-store"});res.end(JSON.stringify(obj));};
  const mime=(req.headers["content-type"]||"").split(";")[0].trim();
  if(!["audio/mp4","audio/webm","audio/ogg"].includes(mime))return reply(415,{message:"Unsupported recording format."});
  if(req.headers["sec-fetch-site"]==="cross-site")return reply(403,{message:"Open Connect to record."});
  if(!process.env.ELEVENLABS_API_KEY)return reply(503,{message:"Speech recognition is not configured."});
  if(transcriptionsInFlight>=3)return reply(429,{message:"Speech recognition is busy. Try again shortly."});
  transcriptionsInFlight++;
  try{
    let bytes=0; const chunks=[];
    for await(const c of req){bytes+=c.length;if(bytes>8*1024*1024)return reply(413,{message:"Recording too large. Try a shorter message."});chunks.push(c);}
    if(!bytes)return reply(400,{message:"Empty recording."});
    const form=new FormData();form.append("model_id","scribe_v2");form.append("tag_audio_events","false");
    form.append("file",new Blob(chunks,{type:mime}),"recording."+mime.split("/")[1]);
    const upstream=await fetch("https://api.elevenlabs.io/v1/speech-to-text",{method:"POST",headers:{"xi-api-key":process.env.ELEVENLABS_API_KEY},body:form,signal:AbortSignal.timeout(60000)});
    if(!upstream.ok)return reply(502,{message:"Speech recognition unavailable ("+upstream.status+")."});
    const d=await upstream.json();return reply(200,{text:String(d.text||"").trim(),language:d.language_code||"",confidence:d.language_probability??null});
  }catch{return reply(502,{message:"Could not transcribe the recording."});}finally{transcriptionsInFlight--;}
}

// Single-use credentials only. Bound issuance even across different clients.
const tokenTimes=[];
async function liveToken(req,res){
  const reply=(status,data={})=>{
    res.writeHead(status,{"Content-Type":"application/json","Cache-Control":"no-store"});
    res.end(JSON.stringify(data));
  };
  if(req.headers.origin!=="https://"+req.headers.host || req.headers["x-connecting"]!=="dictate")
    return reply(403);
  const key=process.env.ELEVENLABS_API_KEY;
  if(!key)return reply(503);
  const now=Date.now();
  while(tokenTimes.length && tokenTimes[0]<now-60000)tokenTimes.shift();
  if(tokenTimes.length>=12)return reply(429);
  tokenTimes.push(now);
  try{
    const r=await fetch("https://api.elevenlabs.io/v1/single-use-token/realtime_scribe",{
      method:"POST",headers:{"xi-api-key":key},signal:AbortSignal.timeout(6000)
    });
    if(!r.ok)return reply(502);
    const {token}=await r.json();
    if(!token || typeof token!=="string")return reply(502);
    reply(200,{token});
  }catch{reply(502);}
}

http.createServer((req,res)=>{
  const url = new URL(req.url, "http://localhost");
  let pathname = decodeURIComponent(url.pathname);
  if(pathname==="/api/live-token" && req.method==="POST")return liveToken(req,res);
  if(pathname==="/api/transcribe" && req.method==="POST")return transcribeRecording(req,res);
  if (pathname === "/api/claude" && req.method === "POST") {
    return handleClaude(req,res);
  }
  if (pathname === "/api/tts" && req.method === "POST") {
    return handleTTS(req,res);
  }
  if (pathname === "/api/voice-video" && req.method === "POST") {
    return handleVoiceVideo(req,res);
  }
  if (pathname === "/" || pathname === "") pathname = "/index.html";
  const file = path.join(root, pathname.replace(/^\/+/, ""));
  if (!file.startsWith(root)) {
    res.writeHead(403); return res.end("Forbidden");
  }
  fs.readFile(file,(err,data)=>{
    if(err){
      fs.readFile(path.join(root,"index.html"),(e,fallback)=>{
        if(e){res.writeHead(404);return res.end("Not found");}
        res.writeHead(200,{"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store"});
        res.end(Buffer.from(fallback.toString("utf8").replace("</body>","<script src=\"/ui-fix.js?v=20261005b\"></script><script src=\"/app-fix.js?v=20261005b\"></script></body>"),"utf8"));
      });
      return;
    }
    res.writeHead(200,{
      "Content-Type":types[path.extname(file)] || "application/octet-stream",
      "Cache-Control": (pathname.endsWith(".html") || pathname.endsWith(".js")) ? "no-store" : "public, max-age=3600",
      "X-Content-Type-Options":"nosniff",
      "Referrer-Policy":"same-origin"
    });
    res.end(pathname.endsWith(".html") ? Buffer.from(data.toString("utf8").replace("</body>","<script src=\"/ui-fix.js?v=20261005b\"></script><script src=\"/app-fix.js?v=20261005b\"></script></body>"),"utf8") : data);
  });
}).listen(port,()=>console.log("Connecting live on port "+port));