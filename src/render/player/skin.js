// 몸 재질의 피부색 바꾸기. 기본색 텍스처를 그대로 쓰되 셰이더에서 색조만 목표 피부색으로 옮긴다.
// 근육 음영(밝기 변화)은 텍스처 것을 남기고, 채도가 낮은 곳(그려 둔 회색 속옷)은 건드리지 않는다.
import { Color } from 'three';

// 텍스처 피부 칸의 평균(선형 색)과 평균 밝기. Quaternius 몸 텍스처에서 채도 높은 칸만 평균냈다.
// 몸 텍스처는 성별마다 달라서 모델별로 둔다(같은 팩의 T_Superhero_Male_Dark 와 T_Superhero_Female_Dark_BaseColor).
export const SKIN_PROFILES = {
  male: { id: 'male', baseSkin: [0.3869, 0.1765, 0.082], baseLum: 0.2144 },
  female: { id: 'female', baseSkin: [0.4027, 0.1857, 0.0856], baseLum: 0.2245 },
};

// 텍스처 UV 에서 수염 그림자가 있는 얼굴 칸(왼쪽 위 사각형, glTF UV 는 위가 0). 여자는 이 그림자를 걷어 낸다.
const FACE_U = [0.0, 0.38];
const FACE_V = [0.2, 0.39];

// material 은 GLB 의 Body 재질을 복제한 MeshStandardMaterial. 피부 값은 material.userData.skin 에 둔다.
// profile 은 SKIN_PROFILES 의 값(몸 텍스처 기준 평균). 생략하면 남자 몸이다.
export function setupSkinMaterial(material, profile = SKIN_PROFILES.male) {
  const { baseSkin, baseLum } = profile;
  const uniforms = {
    uSkin: { value: new Color(0xd9a67c) },
    uSoftFace: { value: 0 },
  };
  material.userData.skin = uniforms;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uSkin = uniforms.uSkin;
    shader.uniforms.uSoftFace = uniforms.uSoftFace;
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform vec3 uSkin;
uniform float uSoftFace;`,
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
{
  vec3 al = diffuseColor.rgb;
  float lum = dot(al, vec3(0.2126, 0.7152, 0.0722));
  float mx = max(al.r, max(al.g, al.b));
  float mn = min(al.r, min(al.g, al.b));
  float skinMask = smoothstep(0.12, 0.26, (mx - mn) / max(mx, 0.001));
  // 얼굴의 수염 그림자: 남자 몸에 여자 look 을 입힌 경우(여자 모델을 못 읽었을 때)만 밝기를 평균 쪽으로 끌어올려 걷어 낸다
  vec2 fuv = vMapUv;
  float faceBox = step(${FACE_U[0].toFixed(2)}, fuv.x) * step(fuv.x, ${FACE_U[1].toFixed(2)})
                * step(${FACE_V[0].toFixed(2)}, fuv.y) * step(fuv.y, ${FACE_V[1].toFixed(2)});
  float lift = uSoftFace * faceBox * smoothstep(0.30, 0.16, lum);
  lum = mix(lum, ${(baseLum * 1.02).toFixed(4)}, lift);
  vec3 baseSkin = vec3(${baseSkin.map((v) => v.toFixed(4)).join(', ')});
  // 밝기 비율을 목표색에 곱하고, 입술 같은 색 차이는 성분 비율로 조금 남긴다
  vec3 tinted = uSkin * (lum / ${baseLum.toFixed(4)});
  vec3 detail = al * (uSkin / baseSkin);
  vec3 skinOut = mix(detail, tinted, 0.7);
  diffuseColor.rgb = mix(al, skinOut, skinMask);
}`,
      );
  };
  // 셰이더 변형이 같다는 표시(여러 선수가 같은 프로그램을 쓰게)
  material.customProgramCacheKey = () => `player-skin-v1-${profile.id}`;
  return uniforms;
}

export function setSkin(material, hex, female) {
  const u = material.userData.skin;
  u.uSkin.value.set(hex);
  u.uSoftFace.value = female ? 1 : 0;
}
