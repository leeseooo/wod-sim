#!/bin/sh
# 박스 NPC 사람 네 명의 몸 GLB 를 한 번에 굽는다(저장소 루트에서 실행). 자세한 처리는 prep_npc.py 머리말.
set -e
B=/opt/homebrew/bin/blender
for id in seungwoo sanghyun; do
  $B -b --factory-startup -P scripts/blender/prep_npc.py -- public/models/athlete.glb public/models/npc-$id.glb $id
done
for id in jeonga chaewon; do
  $B -b --factory-startup -P scripts/blender/prep_npc.py -- public/models/athlete-female.glb public/models/npc-$id.glb $id
done
