#!/usr/bin/env bash
# Génère les sons de Tekkos (THE_PLAN §3.5, docs/ASSETS.md A8) : sons originaux synthétisés avec ffmpeg,
# sans aucun échantillon extérieur. Le résultat est déterministe (bruits à graine fixe).
#
# Sortie :
#   assets/export/audio/*.wav             sons séparés, normalisés (fichiers de travail, non versionnés)
#   assets/export/audio/tekkos-sprite.*   sprite assemblé (WAV, WebM Opus, MP3)
#   front/public/audio/tekkos-sprite.webm et .mp3   copies publiées
#   front/src/audio/sprite.json           positions pour Howler : {nom: [début_ms, durée_ms, boucle?]}
#
# Usage : bash assets/audio/build-sounds.sh   (depuis n'importe quel dossier ; ffmpeg et jq requis)
set -euo pipefail
export LC_ALL=C   # nombres avec un point décimal (awk, ffmpeg)

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
OUT="$ROOT/assets/export/audio"
PUB="$ROOT/front/public/audio"
JSON="$ROOT/front/src/audio/sprite.json"
FFMPEG="${FFMPEG:-ffmpeg}"
SR=48000
GAP_MS=300            # silence entre deux sons du sprite (absorbe le décalage d'encodage du MP3)
TP_MAX=-3             # crête vraie maximale (dBTP) : aucun écrêtage

command -v "$FFMPEG" >/dev/null || { echo "ffmpeg introuvable" >&2; exit 1; }
command -v jq >/dev/null || { echo "jq introuvable" >&2; exit 1; }
mkdir -p "$OUT" "$PUB"

ff() { "$FFMPEG" -hide_banner -loglevel error -nostdin -y "$@"; }

# Rend un son : render <nom> <durée_ms> <graphe de filtres dont la sortie s'appelle [out]>.
# La longueur est fixée à l'échantillon près (positions exactes dans le sprite).
render() {
  local name="$1" ms="$2" graph="$3"
  local n=$((SR * ms / 1000))
  ff -filter_complex "$graph;[out]aformat=sample_fmts=flt:channel_layouts=mono,aresample=$SR,atrim=end_sample=$n,apad=whole_len=$n[o]" \
    -map '[o]' -c:a pcm_f32le "$OUT/raw-$name.wav"
}

# Normalise un son : mesure EBU R128 (loudnorm), puis gain linéaire unique, borné par la crête vraie.
# Un gain linéaire ne déforme pas le son (la boucle d'ambiance reste sans raccord).
# Les sons de moins de 3 s sont mesurés en boucle, sinon la mesure intégrée n'a pas assez de blocs.
normalize() {
  local name="$1" target="$2" ms="$3"
  local n=$((SR * ms / 1000)) loops=$(((3000 + ms - 1) / ms))
  local stats in_i in_tp gain
  stats="$("$FFMPEG" -hide_banner -nostdin -i "$OUT/raw-$name.wav" \
    -af "aloop=loop=$loops:size=$n,loudnorm=I=$target:TP=$TP_MAX:LRA=11:print_format=json" -f null - 2>&1 |
    sed -n '/^{/,/^}/p')"
  in_i="$(jq -r '.input_i' <<<"$stats")"
  in_tp="$(jq -r '.input_tp' <<<"$stats")"
  gain="$(awk -v t="$target" -v i="$in_i" -v tp="$in_tp" -v m="$TP_MAX" \
    'BEGIN { g = t - i; if (tp + g > m) g = m - tp; printf "%.2f", g }')"
  ff -i "$OUT/raw-$name.wav" -af "volume=${gain}dB" -c:a pcm_s16le "$OUT/$name.wav"
  printf '  %-10s %5d ms  mesuré %6s LUFS, crête %6s dBTP, gain %6s dB\n' "$name" "$ms" "$in_i" "$in_tp" "$gain"
}

echo "Synthèse des sons…"

# 1. Nappe d'ambiance (10 s, boucle). Toutes les fréquences sont des multiples de 0,1 Hz : la partie tonale
#    est exactement périodique sur 10 s. Le bruit, lui, est bouclé par un fondu enchaîné de 1 s entre la fin
#    et le début (out(0) = M(11), out(10-) = M(11-)) : aucun clic au raccord.
render ambient-src 22000 "
aevalsrc='0.30*sin(2*PI*55*t)*(0.7+0.3*sin(2*PI*0.1*t))+0.18*sin(2*PI*82.4*t)*(0.6+0.4*sin(2*PI*0.2*t+1.3))+0.10*sin(2*PI*110.1*t)*(0.5+0.5*sin(2*PI*0.1*t+2.1))+0.05*sin(2*PI*164.9*t)*(0.5+0.5*sin(2*PI*0.3*t+0.4))':s=$SR:d=22[tones];
anoisesrc=c=pink:seed=7:r=$SR:d=22:a=0.5,lowpass=f=350,lowpass=f=350,tremolo=f=0.1:d=0.5,volume=0.5[air];
[tones][air]amix=inputs=2:normalize=0[out]"
ff -i "$OUT/raw-ambient-src.wav" -filter_complex "
[0:a]atrim=start=10,asetpts=PTS-STARTPTS,asplit=3[a][b][c];
[a]atrim=start=1:end=2,asetpts=PTS-STARTPTS,afade=t=in:d=1[h1];
[b]atrim=start=11:end=12,asetpts=PTS-STARTPTS,afade=t=out:d=1[h2];
[h1][h2]amix=inputs=2:normalize=0:duration=first[head];
[c]atrim=start=2:end=11,asetpts=PTS-STARTPTS[body];
[head][body]concat=n=2:v=0:a=1,atrim=end_sample=$((SR * 10)),apad=whole_len=$((SR * 10))[o]" \
  -map '[o]' -c:a pcm_f32le "$OUT/raw-ambient.wav"

# 2. Envoi de la sonde (1 s) : glissando grave ascendant et souffle filtré.
render probe 1000 "
aevalsrc='(0.5*sin(2*PI*(80*t+45*t*t))*exp(-2.2*t)+0.2*sin(2*PI*(160*t+90*t*t))*exp(-3*t))*min(1,t/0.06)':s=$SR:d=1[tone];
anoisesrc=c=pink:seed=11:r=$SR:d=1:a=0.5,bandpass=f=600:width_type=h:w=500,afade=t=in:d=0.15,afade=t=out:st=0.3:d=0.7,volume=0.5[air];
[tone][air]amix=inputs=2:normalize=0,lowpass=f=2500,afade=t=out:st=0.85:d=0.15[out]"

# 3. Onde de choc (1,8 s) : coup sourd dont la hauteur descend de 70 à 40 Hz, grondement et écho court.
render shock 1800 "
aevalsrc='0.9*sin(2*PI*(40*t+10*(1-exp(-3*t))))*min(1,t/0.005)*exp(-2.5*t)':s=$SR:d=1.8[thump];
anoisesrc=c=brown:seed=23:r=$SR:d=1.8:a=0.8,lowpass=f=300,afade=t=out:st=0:d=0.8,volume=0.6[rumble];
[thump][rumble]amix=inputs=2:normalize=0,aecho=0.8:0.5:60|120:0.3|0.2,lowpass=f=900,afade=t=out:st=1.4:d=0.4[out]"

# 4. Allumage d'une étoile (0,3 s) : cliquetis cristallin bref (joué plusieurs fois, à des vitesses variées).
render ignite 300 "
aevalsrc='(0.4*sin(2*PI*1760*t)*exp(-28*t)+0.25*sin(2*PI*2637*t)*exp(-40*t)+0.15*sin(2*PI*3520*t+1)*exp(-55*t))*min(1,t/0.002)':s=$SR:d=0.3,aecho=0.6:0.3:35:0.25,afade=t=out:st=0.24:d=0.06[out]"

# 5. Dissolution du papier (1,5 s) : froissement granuleux (bruit filtré et haché) sur un souffle grave.
render dissolve 1500 "
anoisesrc=c=pink:seed=37:r=$SR:d=1.5:a=0.6,highpass=f=1500,lowpass=f=6000,tremolo=f=23:d=0.8,tremolo=f=7:d=0.5,afade=t=in:d=0.25,afade=t=out:st=0.6:d=0.9[grain];
aevalsrc='0.2*sin(2*PI*70*t)*sin(PI*t/1.5)':s=$SR:d=1.5[body];
[grain][body]amix=inputs=2:normalize=0[out]"

# 6. Fracture de verre (1,3 s) : partiels inharmoniques décalés, éclat de bruit aigu, coup grave.
render shatter 1300 "
aevalsrc='(0.35*sin(2*PI*2793*t)*exp(-9*t)+0.25*sin(2*PI*4127*t)*exp(-14*t)+0.3*if(gte(t,0.04),sin(2*PI*3311*(t-0.04))*exp(-11*(t-0.04)),0)+0.2*if(gte(t,0.09),sin(2*PI*5023*(t-0.09))*exp(-16*(t-0.09)),0)+0.5*sin(2*PI*55*t)*exp(-6*t))*min(1,t/0.003)':s=$SR:d=1.3[ring];
anoisesrc=c=white:seed=41:r=$SR:d=1.3:a=0.5,highpass=f=2500,afade=t=out:st=0:d=0.35:curve=exp,volume=0.7[burst];
[ring][burst]amix=inputs=2:normalize=0,aecho=0.8:0.4:45|90:0.25|0.15,lowpass=f=9000,afade=t=out:st=1.0:d=0.3[out]"

# 7. Recomposition (2 s) : accord grave qui monte en douceur puis se pose.
render recompose 2000 "
aevalsrc='(0.30*sin(2*PI*110*(t+0.01*t*t))+0.22*sin(2*PI*164.8*(t+0.01*t*t))+0.18*sin(2*PI*220*(t+0.01*t*t))+0.08*sin(2*PI*329.6*(t+0.01*t*t)))*if(lt(t,1.4),pow(sin(PI*t/2.8),2),exp(-4*(t-1.4)))':s=$SR:d=2,afade=t=out:st=1.8:d=0.2[out]"

echo "Normalisation (EBU R128, gain linéaire, crête ≤ $TP_MAX dBTP)…"
# Ordre du sprite, durée (ms), cible (LUFS) : la nappe est plus discrète que les effets.
SOUNDS=(
  "ambient 10000 -30"
  "probe 1000 -22"
  "shock 1800 -20"
  "ignite 300 -26"
  "dissolve 1500 -24"
  "shatter 1300 -22"
  "recompose 2000 -22"
)
for entry in "${SOUNDS[@]}"; do
  read -r name ms target <<<"$entry"
  normalize "$name" "$target" "$ms"
done

echo "Assemblage du sprite…"
ff -f lavfi -i "anullsrc=r=$SR:cl=mono" -t "$(awk -v g="$GAP_MS" 'BEGIN { printf "%.3f", g / 1000 }')" \
  -c:a pcm_s16le "$OUT/gap.wav"
list="$OUT/concat.txt"
: >"$list"
json="{"
pos=0
first=1
for entry in "${SOUNDS[@]}"; do
  read -r name ms _ <<<"$entry"
  [[ $first -eq 1 ]] || { echo "file 'gap.wav'" >>"$list"; pos=$((pos + GAP_MS)); json+=","; }
  echo "file '$name.wav'" >>"$list"
  if [[ $name == ambient ]]; then json+="\"$name\":[$pos,$ms,true]"; else json+="\"$name\":[$pos,$ms]"; fi
  pos=$((pos + ms))
  first=0
done
json+="}"
ff -f concat -safe 0 -i "$list" -c:a pcm_s16le "$OUT/tekkos-sprite.wav"

echo "Encodage (WebM Opus, MP3)…"
ff -i "$OUT/tekkos-sprite.wav" -c:a libopus -b:a 48k -application audio -map_metadata -1 -fflags +bitexact -flags:a +bitexact "$OUT/tekkos-sprite.webm"
ff -i "$OUT/tekkos-sprite.wav" -c:a libmp3lame -b:a 96k -map_metadata -1 "$OUT/tekkos-sprite.mp3"

# Contrôle : aucune crête du sprite au-dessus de 0 dBFS.
peak="$("$FFMPEG" -hide_banner -nostdin -i "$OUT/tekkos-sprite.wav" -af volumedetect -f null - 2>&1 |
  sed -n 's/.*max_volume: \(-*[0-9.]*\) dB/\1/p')"
awk -v p="$peak" 'BEGIN { exit !(p < 0) }' || { echo "Écrêtage détecté (crête $peak dB)" >&2; exit 1; }

cp "$OUT/tekkos-sprite.webm" "$OUT/tekkos-sprite.mp3" "$PUB/"
# Une ligne par son (forme attendue par Prettier) : {"nom": [début, durée, boucle?], …}
jq -r 'to_entries | map("  \"\(.key)\": \(.value | tojson | gsub(","; ", "))") | "{\n" + join(",\n") + "\n}"' \
  <<<"$json" >"$JSON"

total=$(($(wc -c <"$PUB/tekkos-sprite.webm") + $(wc -c <"$PUB/tekkos-sprite.mp3") + $(wc -c <"$JSON")))
echo "Crête du sprite : $peak dBFS ; durée : $pos ms ; taille publiée : $((total / 1024)) Ko (budget 1 536 Ko)"
[[ $total -le $((1536 * 1024)) ]] || { echo "Budget dépassé" >&2; exit 1; }
