/** Only rewrite unsigned, versioned Cloudinary image URLs; preserve other providers and tokens. */
export function productThumbnailUrl(source: string): string {
  try {
    const url = new URL(source)
    if (
      url.protocol !== 'https:' ||
      url.hostname !== 'res.cloudinary.com' ||
      url.search ||
      url.pathname.includes('/s--')
    )
      return source
    const path = url.pathname.match(/^(\/[^/]+\/image\/upload\/)((?:[^/]+\/)*?)(v\d+\/.+)$/)
    if (!path) return source
    url.pathname = `${path[1]}${path[2]}c_limit,w_96,h_96/f_auto/q_auto/${path[3]}`
    return url.toString()
  } catch {
    return source
  }
}
