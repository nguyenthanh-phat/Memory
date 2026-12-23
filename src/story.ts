import { asset } from './assets'

export type MediaId = number | 'night'

/** The only words on the page. */
export const title = 'Kỷ niệm ở Nhà\u00a0thờ\u00a0Đức\u00a0Bà'

export interface Station { name: string; photos: MediaId[]; startsGroup?: boolean }

// The walk inside the egg. Photos keep their number in the original folder
// (24 to 28 are left out: blurred, or covered by a passer-by). They and the video
// belong to the place they were taken; `name` is read by screen readers only.
export const stations: Station[] = [
  { name: 'Nhà thờ nhìn từ phía xa', photos: [32, 33], startsGroup: true },
  { name: 'Ba má bên kia đường', photos: [34, 35] },
  { name: 'Hai tháp chuông trong đêm', photos: [18, 19] },
  { name: 'Phố lên đèn', photos: [31, 'night'] },
  { name: 'Mặt tiền Bưu điện', photos: [7, 8, 9, 10], startsGroup: true },
  { name: 'Đồng hồ Bưu điện', photos: [11, 12, 13] },
  { name: 'Trước Bưu điện', photos: [14, 15, 16, 17] },
  { name: 'Má dưới ánh sao', photos: [21, 22, 23], startsGroup: true },
  { name: 'Ba và má dưới ngôi sao', photos: [29, 30] },
  { name: 'Bên hông nhà thờ', photos: [1, 2, 3], startsGroup: true },
  { name: 'Ba và má', photos: [4, 5, 6] },
  { name: 'Hai người giữa phố lên đèn', photos: [36, 37, 38] },
  { name: 'Con và má', photos: [20], startsGroup: true },
]

const WIDE_IDS = new Set<MediaId>([7, 8, 9, 10, 20])
export const aspectOf = (id: MediaId): number => id === 'night' ? .5625 : WIDE_IDS.has(id) ? 2.2 : .455

/** Lightbox order: the same order as the walk. */
export const library: { id: MediaId; caption: string }[] =
  stations.flatMap(({ name, photos }) => photos.map(id => ({ id, caption: name })))
export const libraryIndex = (id: MediaId): number => library.findIndex(item => item.id === id)
const SUFFIX = { full: '', small: '-sm', tiny: '-xs' } as const
export const mediaUrl = (id: MediaId, size: keyof typeof SUFFIX = 'full'): string => asset(`memories/${id}${SUFFIX[size]}.webp`)
