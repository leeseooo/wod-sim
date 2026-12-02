// 플레이어 프로필: { name, sex }. DOM, three.js, 시계를 모른다.
// 모양을 단순하게 둔다. 칸을 더 늘릴 때는 DEFAULT_PROFILE 과 normalizeProfile 에 한 줄씩 더한다.
//
// 저장은 원판 저장(hud/plates-model.js)과 같은 방식이다: localStorage 꼴 { getItem, setItem } 을 받고,
// 없거나 깨졌거나 접근이 막혀도 기본값으로 돈다(던지지 않는다).

export const STORAGE_KEY = 'wod-sim.profile';
export const SEXES = Object.freeze(['male', 'female']);
export const NAME_MAX = 12; // 이름 길이 상한(글자 수)

export const DEFAULT_PROFILE = Object.freeze({ name: '', sex: 'male' });

// 어떤 값이 와도 { name, sex } 로 맞춘다. 모르는 칸은 버리고 틀린 칸은 기본값이다.
export function normalizeProfile(raw) {
  const src = raw !== null && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const name = typeof src.name === 'string' ? src.name.trim().slice(0, NAME_MAX) : '';
  const sex = SEXES.includes(src.sex) ? src.sex : DEFAULT_PROFILE.sex;
  return Object.freeze({ name, sex });
}

export const createProfile = (patch = {}) => normalizeProfile({ ...DEFAULT_PROFILE, ...patch });

// 새 프로필을 돌려준다(원본은 안 바꾼다). 모르는 칸은 무시하고, 틀린 값은 지금 값을 지킨다.
export function updateProfile(profile, patch = {}) {
  const base = normalizeProfile(profile);
  const next = { ...base };
  if (typeof patch.name === 'string') next.name = patch.name;
  if (SEXES.includes(patch.sex)) next.sex = patch.sex;
  return normalizeProfile(next);
}

export function loadProfile(storage) {
  try {
    const raw = storage?.getItem(STORAGE_KEY) ?? null;
    return raw === null ? createProfile() : normalizeProfile(JSON.parse(raw));
  } catch {
    return createProfile();
  }
}

// 저장에 성공하면 true. 저장소가 없거나 막혀 있으면 false.
export function saveProfile(storage, profile) {
  try {
    if (!storage) return false;
    storage.setItem(STORAGE_KEY, JSON.stringify(normalizeProfile(profile)));
    return true;
  } catch {
    return false;
  }
}
