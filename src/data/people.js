// 박스에 서는 NPC 설정 값. 순수 데이터라서 THREE 도 DOM 도 쓰지 않는다.
// 모두 가상의 인물이다. 실제 사람의 얼굴이나 체형을 따르지 않고 아래 값만으로 만든다.
// 대사는 여기에 쓰지 않는다(대화는 다음 단계). persona 는 말투와 행동을 정할 때 참고하는 성격 한 줄이다.
//
// 몸은 선수와 같은 Quaternius 몸에서 체형만 바꿔 구운 GLB 다(public/models/npc-<id>.glb, 만든 법은 docs/assets/npc.md).
// 체형 값은 scripts/blender/prep_npc.py 의 PRESETS 에 있고, 여기서는 키(height)만 다시 적는다.
//
// 길이 단위는 미터, 각도 단위는 도(deg). 색은 0xRRGGBB.
// look 은 선수 look 과 같은 모양이다(src/render/player/look.js). sex, skin, hair{style,color},
//   top{color,accent}, bottom{color,accent}, shoes{color,sole}, sleeve, legs.
//   hair.style: buzz, short, bob, long, buns, none. sleeve, legs: short, long.
// posture 값: lean 상체 숙임(도), headPitch 고개 숙임(도), headTilt 고개 기울임(도), armOut 팔이 몸에서 벌어진 각(도),
//   legSpread 다리 벌림(도), shoulderRoll 어깨가 앞으로 말린 정도(도)
// gait 값: step 보폭 배율, swing 팔 흔들기 배율, bounce 위아래 출렁임 배율

export const PEOPLE = [
  {
    id: 'seungwoo',
    name: '승우',
    role: 'member',
    age: 40,
    sex: 'm',
    persona: '말수가 적고 운동은 묵묵히 한다. 무게 앞에서는 진지하고 아내 앞에서는 순해진다.',
    height: 1.84,
    look: {
      sex: 'male',
      skin: 0xc58a5f,
      hair: { style: 'short', color: 0x1d1612 },
      top: { color: 0x1f4fa8, accent: 0x15316b },
      bottom: { color: 0x1c1d22, accent: 0x8a8f99 },
      shoes: { color: 0xd8d8d2, sole: 0x2a2a2e },
      sleeve: 'short',
      legs: 'short',
    },
    posture: {
      lean: 1,
      headPitch: 0,
      headTilt: 0,
      armOut: 11,
      legSpread: 3,
      shoulderRoll: 0,
    },
    gait: { step: 1.08, swing: 0.9, bounce: 0.9 },
  },
  {
    id: 'jeonga',
    name: '정아',
    role: 'member',
    age: 40,
    sex: 'f',
    persona: '살갑지만 낯을 가린다. 먼저 말을 걸기 전에 한 번 망설인다.',
    height: 1.5,
    look: {
      sex: 'female',
      skin: 0xf0c7a4,
      hair: { style: 'bob', color: 0x3b2a22 },
      top: { color: 0xb8a4e6, accent: 0x8f7bc4 },
      bottom: { color: 0x3b3d4a, accent: 0x3b3d4a },
      shoes: { color: 0xf1ece6, sole: 0xc9b8e8 },
      sleeve: 'long',
      legs: 'long',
    },
    posture: {
      lean: 3,
      headPitch: 5,
      headTilt: 3,
      armOut: 10,
      legSpread: 4,
      shoulderRoll: 5,
    },
    gait: { step: 0.9, swing: 0.7, bounce: 0.8 },
  },
  {
    id: 'sanghyun',
    name: '상현',
    role: 'coach',
    age: 35,
    sex: 'm',
    persona: '농담을 잘 던지는 코치. 회원이 힘들어할 때 가장 크게 응원한다.',
    height: 1.7,
    look: {
      sex: 'male',
      skin: 0xb77d56,
      hair: { style: 'buzz', color: 0x2a1d15 },
      top: { color: 0x24262c, accent: 0xf27a1a },
      bottom: { color: 0x6c707a, accent: 0xf27a1a },
      shoes: { color: 0x24262c, sole: 0xf27a1a },
      sleeve: 'short',
      legs: 'short',
    },
    posture: {
      lean: 7,
      headPitch: 6,
      headTilt: 0,
      armOut: 20,
      legSpread: 5,
      shoulderRoll: 10,
    },
    gait: { step: 0.92, swing: 1.1, bounce: 1.15 },
  },
  {
    id: 'chaewon',
    name: '채원',
    role: 'owner',
    age: 38,
    sex: 'f',
    persona: '박스 사장님이자 코치. 회원 이름과 사정을 다 기억하고 먼저 살갑게 인사한다.',
    height: 1.65,
    look: {
      sex: 'female',
      skin: 0xe6b490,
      hair: { style: 'long', color: 0x4a2f22 },
      top: { color: 0x2fa598, accent: 0xffffff },
      bottom: { color: 0x1e2026, accent: 0x2fa598 },
      shoes: { color: 0xf5f5f0, sole: 0x2fa598 },
      sleeve: 'short',
      legs: 'long',
    },
    posture: {
      lean: 1,
      headPitch: 0,
      headTilt: -2,
      armOut: 5,
      legSpread: 1,
      shoulderRoll: 0,
    },
    gait: { step: 1.0, swing: 1.0, bounce: 1.0 },
  },
];

// 채원 코치의 강아지. 몸은 Quaternius Shiba Inu 를 크림색으로 칠해 구운 GLB 다(public/models/dog-cashew.glb, docs/assets/dog.md).
// size 는 어깨 높이(m)이고 GLB 를 이 높이에 맞춰 키운다. 색(fur 등)은 구울 때 정한 값을 적어 둔 것이다.
export const DOG = {
  id: 'cashew',
  kind: 'dog',
  name: '캐슈',
  role: 'pet',
  owner: 'chaewon',
  persona: '사람을 좋아하는 하얀 강아지. 꼬리부터 반갑다고 말한다.',
  size: 0.36,
  fur: 0xf6f3ec,
  furShade: 0xe3ddd0,
  nose: 0x1a1414,
  eye: 0x120d0c,
  tongue: 0xe98a94,
};

export const ALL_NPCS = [...PEOPLE, DOG];

export function getNpc(id) {
  return ALL_NPCS.find((n) => n.id === id) ?? null;
}
