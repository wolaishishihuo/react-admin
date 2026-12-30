import { cleanup, render, waitFor } from '@testing-library/react';
import type { MapSeriesOption } from 'echarts';
import type { EChartsType } from 'echarts/core';
import { SVGRenderer } from 'echarts/renderers';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import MapChart from '@/components/Echarts/charts/MapChart';
import echarts from '@/components/Echarts/config';
import { MAP_COLORS } from '@/components/Echarts/theme';

vi.mock('@/components/Echarts/config', async importOriginal => {
  const { default: engine } = await importOriginal<typeof import('@/components/Echarts/config')>();
  return {
    default: {
      ...engine,
      init: vi.fn(() => engine.init(undefined, undefined, { renderer: 'svg', ssr: true, width: 800, height: 600 }))
    }
  };
});

beforeEach(() => {
  echarts.use(SVGRenderer);
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    measureText: (text: string) => ({ width: text.length * 7 })
  } as unknown as CanvasRenderingContext2D);
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 800, 600));
  class Observer {
    observe() {}
    disconnect() {}
  }
  vi.stubGlobal('IntersectionObserver', Observer);
  vi.stubGlobal('ResizeObserver', Observer);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function waitForMap() {
  await waitFor(() => expect(echarts.init).toHaveBeenCalledOnce());
  return vi.mocked(echarts.init).mock.results[0].value as EChartsType;
}

function clickRegion(chart: EChartsType, longitude: number, latitude: number) {
  const [x, y] = chart.convertToPixel({ seriesIndex: 0 }, [longitude, latitude]);
  const renderer = chart.getZr();
  renderer.trigger('click', renderer.findHover(x, y));
  renderer.animation.trigger('frame', 16);
}

function expectSelection(chart: EChartsType, name?: string) {
  const series = (chart.getOption().series as MapSeriesOption[])[0];
  const selected = Object.entries(series.selectedMap ?? {}).filter(([, active]) => active);
  expect(selected.map(([key]) => key)).toEqual(name ? [name] : []);
  expect(chart.renderToSVGString().includes(MAP_COLORS.selected)).toBe(Boolean(name));
}

it('switches and clears controlled regions on one map, preserving native selection when uncontrolled', async () => {
  const data = [{ name: '北京市', selected: true }, { name: '天津市' }];
  const onRenderComplete = vi.fn();
  const view = render(<MapChart mapData={data} selectedRegion='北京市' onRenderComplete={onRenderComplete} />);
  const chart = await waitForMap();
  expect(onRenderComplete).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ id: chart.id }));
  expectSelection(chart, '北京市');
  view.rerender(<MapChart mapData={data} selectedRegion='天津市' />);
  expectSelection(chart, '天津市');
  clickRegion(chart, 116.4, 39.9);
  expectSelection(chart, '天津市');
  view.rerender(<MapChart mapData={data} selectedRegion='' />);
  expectSelection(chart);
  clickRegion(chart, 116.4, 39.9);
  expectSelection(chart);
  view.rerender(<MapChart mapData={data} />);
  expectSelection(chart, '北京市');
  clickRegion(chart, 117.2, 39.12);
  view.rerender(<MapChart mapData={data} showLabels={false} />);
  expectSelection(chart, '天津市');
  expect(echarts.init).toHaveBeenCalledOnce();
});

it('keeps region metadata for sparse map values and respects caller overrides', async () => {
  const onRegionClick = vi.fn();
  const data = [{ name: '北京市', value: 2 }];
  const view = render(<MapChart mapData={data} selectedRegion='天津市' onRegionClick={onRegionClick} />);
  const chart = await waitForMap();
  clickRegion(chart, 116.4, 39.9);
  expect(onRegionClick).toHaveBeenLastCalledWith({ name: '北京市', adcode: '110000', level: 'province' });
  clickRegion(chart, 117.2, 39.12);
  expect(onRegionClick).toHaveBeenLastCalledWith({ name: '天津市', adcode: '120000', level: 'province' });
  expectSelection(chart, '天津市');
  const option = chart.getOption();
  const series = (option.series as MapSeriesOption[])[0];
  expect(series.data?.[0]).toMatchObject({ name: '北京市', value: 2 });
  expect(series.data?.[1]).toMatchObject({ name: '天津市' });
  expect(series.data?.[1]).not.toHaveProperty('value');
  const [{ formatter }] = option.tooltip as { formatter: (item: { name: string }) => string }[];
  expect(formatter({ name: '天津市' })).toContain('120000');
  expect(data).toEqual([{ name: '北京市', value: 2 }]);

  const custom = [{ name: '天津市', value: 0, adcode: 0, level: 'custom' }];
  view.rerender(<MapChart mapData={custom} selectedRegion='天津市' onRegionClick={onRegionClick} />);
  expectSelection(chart, '天津市');
  // 取消另一地区的选中，检查引擎上报的天津索引是否也跟随数据重排。
  const selection = vi.fn();
  chart.on('selectchanged', selection);
  chart.dispatchAction({ type: 'unselect', seriesIndex: 0, name: '北京市' });
  expect(selection.mock.calls[0][0].selected).toEqual([{ seriesIndex: 0, dataIndex: [0] }]);
  clickRegion(chart, 117.2, 39.12);
  expect(onRegionClick).toHaveBeenLastCalledWith({ name: '天津市', adcode: '0', level: 'custom' });
  expect((chart.getOption().series as MapSeriesOption[])[0].data?.[0]).toMatchObject(custom[0]);
});
