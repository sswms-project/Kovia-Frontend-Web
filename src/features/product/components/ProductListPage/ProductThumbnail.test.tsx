import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import { ProductThumbnail } from './ProductThumbnail'
import { productThumbnailUrl } from '../../utils/product-thumbnail'

afterEach(cleanup)
const original = 'https://res.cloudinary.com/kovia/image/upload/v123/products/a.jpg'

it('adds the bounded thumbnail after existing transformations and keeps version/public ID', () => {
  expect(productThumbnailUrl(original)).toBe(
    'https://res.cloudinary.com/kovia/image/upload/c_limit,w_96,h_96/f_auto/q_auto/v123/products/a.jpg'
  )
  expect(productThumbnailUrl(original.replace('/v123/', '/c_limit,w_800/v123/'))).toContain(
    '/c_limit,w_800/c_limit,w_96,h_96/'
  )
})

it.each([
  '/products/a.jpg',
  'data:image/png;base64,abc',
  'https://images.example.com/a.jpg',
  original + '?__cld_token__=private',
  original.replace('/v123/', '/s--signature--/v123/'),
  original.replace('/image/upload/', '/image/authenticated/'),
  original.replace('/v123/', '/'),
])('preserves unsupported or signed sources: %s', (source) => {
  expect(productThumbnailUrl(source)).toBe(source)
})

it('renders a native lazy, async image with stable dimensions and no preload Avatar', () => {
  render(<ProductThumbnail imageUrl={original} productName="Kính" />)
  const image = screen.getByAltText('Ảnh Kính')
  expect(image).toHaveAttribute('src', productThumbnailUrl(original))
  expect(image).toHaveAttribute('loading', 'lazy')
  expect(image).toHaveAttribute('decoding', 'async')
  expect(image).toHaveAttribute('width', '48')
  expect(image).toHaveAttribute('height', '48')
  expect(image).not.toHaveAttribute('srcset')
})

it('tries original once on thumbnail failure, then holds the same frame with a fallback', () => {
  render(<ProductThumbnail imageUrl={original} productName="Kính" />)
  const image = screen.getByAltText('Ảnh Kính')
  const frame = image.parentElement
  fireEvent.error(image)
  expect(screen.getByAltText('Ảnh Kính')).toHaveAttribute('src', original)
  fireEvent.error(screen.getByAltText('Ảnh Kính'))
  expect(
    screen.getByRole('img', { name: 'Chưa có ảnh hoặc không tải được ảnh' }).parentElement
  ).toBe(frame)
  expect(frame).toHaveClass('size-12')
  expect(frame?.querySelector('img')).toBeNull()
})

it('uses fallback without a request when missing, and a new keyed source resets failure', () => {
  const { rerender } = render(<ProductThumbnail key="none" imageUrl={null} productName="Kính" />)
  expect(screen.getByRole('img')).toHaveAccessibleName('Chưa có ảnh hoặc không tải được ảnh')
  rerender(<ProductThumbnail key={original} imageUrl={original} productName="Kính" />)
  expect(screen.getByAltText('Ảnh Kính')).toHaveAttribute('src', productThumbnailUrl(original))
})
