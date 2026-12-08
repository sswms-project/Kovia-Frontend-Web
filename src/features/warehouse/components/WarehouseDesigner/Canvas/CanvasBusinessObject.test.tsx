import type { ComponentProps, ReactNode } from 'react'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { mapWarehouseLayoutScene } from '../../../utils/layout-scene-mapper'
import { locationScene } from '../../../utils/warehouse-stock-location.test-fixtures'
import { useCanvasSceneData } from '../../../hooks/use-canvas-scene-data'
import { CanvasBusinessObject } from './CanvasBusinessObject'
import type { CanvasPalette } from './canvas-palette'

vi.mock('react-konva', () => ({
  Group: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
  Rect: ({ name, stroke }: { name?: string; stroke?: string }) => (
    <div data-testid={name} data-stroke={stroke} />
  ),
  Text: () => null,
  Line: () => null,
}))
vi.mock('./CanvasSelectionBadge', () => ({
  CanvasSelectionBadge: () => <span data-testid="selected-rack-badge" />,
}))

const palette: CanvasPalette = {
  background: '#ffffff',
  foreground: '#111111',
  muted: '#eeeeee',
  border: '#cccccc',
  primary: '#225522',
  accent: '#ddeeff',
  destructive: '#ff0000',
  errorContainer: '#ffeeee',
  card: '#ffffff',
  warning: '#ffaa00',
  warningContainer: '#ffffee',
  selectionFill: '#ffeecc',
  selectionForeground: '#553300',
  viewerSelected: '#ff9900',
  viewerOccupied: '#ddeedd',
  heatLow: '#eeffee',
  heatMid: '#ffffdd',
  heatHigh: '#ffdddd',
}
type ObjectProps = ComponentProps<typeof CanvasBusinessObject>

function Rack({
  selection,
  mode = 'viewer',
  scale = 1,
}: {
  selection: ObjectProps['selection']
  mode?: ObjectProps['mode']
  scale?: number
}) {
  const scene = mapWarehouseLayoutScene(locationScene()).editorScene
  const data = useCanvasSceneData({ scene, mode, metric: 'capacity', highlight: 'all' })
  return (
    <CanvasBusinessObject
      target="rack"
      object={scene.racks[0]!}
      scene={scene}
      data={data}
      selection={selection}
      selectedZoneId="zone-a"
      mode={mode}
      canConfigure={false}
      palette={palette}
      viewportScale={scale}
      rackGestures={{
        cancel: vi.fn(),
        selectRack: vi.fn(),
        dragStart: vi.fn(),
        dragMove: vi.fn(),
        dragEnd: vi.fn(),
        nudge: vi.fn(),
        finishNudge: vi.fn(),
        startBox: vi.fn(),
        moveBox: vi.fn(),
        finishBox: vi.fn(),
        guides: [],
        marquee: null,
        isClickSuppressed: () => false,
      }}
      onSelect={vi.fn()}
      onCommitGeometry={vi.fn()}
      setObjectNode={vi.fn()}
      showHoverInfo={vi.fn()}
      hideHoverInfo={vi.fn()}
    />
  )
}

afterEach(cleanup)

it.each([1, 0.1])('marks the containing rack on initial slot selection at scale %s', (scale) => {
  render(<Rack selection={{ kind: 'slot', id: 'slot-a' }} scale={scale} />)
  expect(screen.getByTestId('rack:rack-a')).toHaveAttribute('data-stroke', palette.viewerSelected)
  expect(screen.getByTestId('selected-rack-badge')).toBeInTheDocument()
  if (scale === 0.1) expect(screen.queryByTestId('slot:slot-a')).not.toBeInTheDocument()
})

it('moves the marker with the selection and keeps direct rack selection', () => {
  const view = render(<Rack selection={{ kind: 'slot', id: 'slot-a' }} />)
  view.rerender(<Rack selection={{ kind: 'slot', id: 'other-slot' }} />)
  expect(screen.getByTestId('rack:rack-a')).toHaveAttribute('data-stroke', palette.foreground)
  expect(screen.queryByTestId('selected-rack-badge')).not.toBeInTheDocument()
  view.rerender(<Rack selection={{ kind: 'rack', id: 'rack-a' }} />)
  expect(screen.getByTestId('selected-rack-badge')).toBeInTheDocument()
})

it('does not change rack selection styling in the designer', () => {
  render(<Rack selection={{ kind: 'slot', id: 'slot-a' }} mode="designer" />)
  expect(screen.getByTestId('rack:rack-a')).toHaveAttribute('data-stroke', palette.foreground)
  expect(screen.queryByTestId('selected-rack-badge')).not.toBeInTheDocument()
})
