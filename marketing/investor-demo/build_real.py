import json, subprocess, os, sys
OUT='/home/claude/gp-film/assets/footage_real'; os.makedirs(OUT, exist_ok=True)
for clip in sorted(os.listdir('frames_real')):
    d=f'frames_real/{clip}'; m=json.load(open(f'{d}/meta.json'))
    fr=m['frames']; t0=fr[0][1]
    # end: last event or last frame + 0.6s
    ev=[e['t'] for e in m['events']]
    end=max([fr[-1][1]+0.6]+ev)
    lines=[]
    for i,(fn,t) in enumerate(fr):
        nt = fr[i+1][1] if i+1<len(fr) else end
        lines.append(f"file '{os.path.abspath(d)}/{fn}'\nduration {max(0.001,nt-t):.4f}")
    lines.append(f"file '{os.path.abspath(d)}/{fr[-1][0]}'")
    open(f'{d}/list.txt','w').write('\n'.join(lines))
    tmp=f'{OUT}/{clip}.tmp.mp4'
    r=subprocess.run(['ffmpeg','-y','-v','error','-f','concat','-safe','0','-i',f'{d}/list.txt','-vf','fps=30,scale=3200:1800:flags=lanczos,format=yuv420p','-c:v','libx264','-crf','14','-preset','veryfast','-g','15','-movflags','+faststart',tmp])
    if r.returncode==0: os.rename(tmp,f'{OUT}/{clip}.mp4')
    dur=float(subprocess.check_output(['ffprobe','-v','error','-show_entries','format=duration','-of','csv=p=0',f'{OUT}/{clip}.mp4']).decode())
    evs={e['label']:round(e['t']-t0,2) for e in m['events']}
    json.dump({'duration':dur,'events':{e['label']:{'t':round(e['t']-t0,3),'box':e['box']} for e in m['events']}}, open(f'{OUT}/{clip}.json','w'), indent=1)
    print(clip, round(dur,2), evs)
