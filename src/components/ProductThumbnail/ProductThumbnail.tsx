'use client'

import Image from 'next/image'
import { useState } from 'react'
import { ImageIcon } from 'lucide-react'
import { cn } from '@/lib/utils'
import { productThumbnailUrl } from './product-thumbnail'

interface ProductThumbnailProps {
  readonly imageUrl: string | null
  readonly productName: string
  readonly className?: string
}

export function ProductThumbnail({ imageUrl, productName, className }: ProductThumbnailProps) {
  const [failure, setFailure] = useState<'none' | 'thumbnail' | 'original'>('none')
  const thumbnail = imageUrl ? productThumbnailUrl(imageUrl) : null
  const source = failure === 'thumbnail' ? imageUrl : thumbnail
  return (
    <div className={cn('bg-muted/20 relative size-12 shrink-0 overflow-hidden border', className)}>
      {source && failure !== 'original' ? (
        <Image
          src={source}
          alt={`Ảnh ${productName}`}
          width={48}
          height={48}
          sizes="48px"
          unoptimized
          loading="lazy"
          decoding="async"
          className="size-full object-contain p-1"
          onError={() =>
            setFailure(failure === 'none' && thumbnail !== imageUrl ? 'thumbnail' : 'original')
          }
        />
      ) : (
        <span
          className="text-muted-foreground flex size-full items-center justify-center"
          role="img"
          aria-label="Chưa có ảnh hoặc không tải được ảnh"
        >
          <ImageIcon className="size-5" aria-hidden="true" />
        </span>
      )}
    </div>
  )
}
