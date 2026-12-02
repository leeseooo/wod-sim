import { describe, expect, it } from 'vitest';
import { buildTown, parseOsm, roadFromWay, serializeTown, WALK_SPEED } from './build.js';
import { makeFakeOsm } from './fake-osm.js';
import { makeProjection } from './geo.js';
import { validateTown } from './validate.js';

const proj = makeProjection({ lat: 37.5, lon: 127.0 });
const wayOf = (tags, localPts) => ({
  id: 1,
  tags,
  pts: localPts,
  closed: false,
});

describe('roadFromWay', () => {
  it('기본 폭과 보도', () => {
    const [primary] = roadFromWay(
      wayOf({ highway: 'primary' }, [
        [0, 0],
        [50, 0],
      ]),
    );
    expect(primary.cls).toBe('primary');
    expect(primary.width).toBe(16);
    expect(primary.sidewalk).toBe('both');
    const [res] = roadFromWay(
      wayOf({ highway: 'residential' }, [
        [0, 0],
        [50, 0],
      ]),
    );
    expect(res.width).toBe(7);
    expect(res.sidewalk).toBe('none');
    const [foot] = roadFromWay(
      wayOf({ highway: 'footway' }, [
        [0, 0],
        [50, 0],
      ]),
    );
    expect(foot.width).toBe(2);
    expect(foot.sidewalk).toBe('none');
  });

  it('연결로는 큰길 등급을 지키되 폭이 좁고 보도가 없다', () => {
    const [link] = roadFromWay(
      wayOf({ highway: 'secondary_link' }, [
        [0, 0],
        [50, 0],
      ]),
    );
    expect(link.cls).toBe('secondary');
    expect(link.width).toBeLessThan(14);
    expect(link.sidewalk).toBe('none');
    expect(link.oneway).toBe(true);
  });

  it('길이 아닌 way 는 버린다', () => {
    expect(
      roadFromWay(
        wayOf({ building: 'yes' }, [
          [0, 0],
          [5, 5],
        ]),
      ),
    ).toEqual([]);
  });
});

describe('parseOsm', () => {
  it('위경도를 로컬 m 로 바꾸고 닫힌 way 의 반복점을 뺀다', () => {
    const { raw } = makeFakeOsm();
    const { nodes, ways } = parseOsm(raw, proj);
    expect(nodes.length).toBeGreaterThan(3);
    const building = ways.find((w) => w.tags.building === 'house');
    expect(building.closed).toBe(true);
    expect(building.pts).toHaveLength(4);
  });
});

describe('buildTown', () => {
  const { raw, config } = makeFakeOsm();
  const { town, stats } = buildTown(raw, config);

  it('길, 건물, 구역이 만들어진다', () => {
    expect(town.roads.length).toBeGreaterThanOrEqual(4);
    expect(town.roads.every((r) => r.link === undefined && r.service === undefined)).toBe(true);
    const apt = town.buildings.find((b) => b.name === '가짜아파트');
    expect(apt.kind).toBe('apartment');
    expect(apt.levels).toBe(15);
    expect(apt.h).toBe(46);
    const house = town.buildings.find((b) => b.source === 'osm' && b.kind === 'house');
    expect(house.levels).toBe(2);
    expect(town.areas.some((a) => a.kind === 'park')).toBe(true);
    expect(stats.infillBuildings).toBeGreaterThan(0);
  });

  it('집은 원점 부근, 박스는 지하 건물', () => {
    expect(Math.hypot(town.home.x, town.home.z)).toBeLessThan(8);
    expect(town.gym.estimated).toBe(true);
    expect(town.gym.floor).toBe('B1');
    const gymB = town.buildings.find((b) => b.id === town.gym.buildingId);
    expect(gymB.basement).toBe(true);
  });

  it('경로가 집에서 박스 문까지 이어지고 안내가 있다', () => {
    expect(town.route.pts.length).toBeGreaterThan(2);
    const first = town.route.pts[0];
    const last = town.route.pts.at(-1);
    expect(Math.hypot(first[0] - town.home.x, first[1] - town.home.z)).toBeLessThan(1);
    expect(Math.hypot(last[0] - town.gym.doorX, last[1] - town.gym.doorZ)).toBeLessThan(1);
    expect(town.route.length).toBeGreaterThan(100);
    expect(town.route.steps.at(-1).text).toBe('지하 계단으로 내려가기');
    expect(stats.walkSeconds).toBeCloseTo(town.route.length / WALK_SPEED, 0);
  });

  it('검사: infill 겹침 0, 경로가 건물 안을 지나지 않음', () => {
    const check = validateTown(town);
    expect(check.infillOverlaps).toBe(0);
    expect(check.osmInfillOverlaps).toBe(0);
    expect(check.onRoad.infill).toBe(0);
    expect(check.routeInBuilding).toBe(0);
  });

  it('같은 입력은 같은 결과(결정적)', () => {
    const again = buildTown(raw, config);
    expect(serializeTown(again.town)).toBe(serializeTown(town));
  });

  it('범위는 길 끝에서 15 m 더', () => {
    const xs = town.roads.flatMap((r) => r.pts.map((p) => p[0]));
    expect(town.bounds.minX).toBeLessThanOrEqual(Math.min(...xs) - 14);
    expect(town.bounds.maxX).toBeGreaterThanOrEqual(Math.max(...xs) + 14);
  });

  it('serializeTown 은 좌표를 소수 둘째 자리까지만 쓴다', () => {
    const text = serializeTown(town);
    expect(text).not.toMatch(/\d\.\d{4,}/);
    expect(text).not.toContain('\n');
    expect(JSON.parse(text).version).toBe(1);
  });

  it('길이 끊기면 어느 길이 끊겼는지 경고로 알린다', () => {
    const cut = {
      elements: raw.elements.filter(
        (e) => !(e.tags && (e.tags.name === '가짜대로1길' || e.tags.name === '가짜대로')),
      ),
    };
    const res = buildTown(cut, config);
    expect(res.town.route.pts).toEqual([]);
    expect(res.stats.warnings.join('\n')).toMatch(/경로를 못 찾음/);
  });
});
