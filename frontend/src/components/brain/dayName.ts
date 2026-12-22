import { formatDate } from '@/components/case/format'

/** An earlier day as the rail and the top line name it, such as `22 Dec`. */
export const dayName = (day: string) => formatDate(day).replace(/ \d{4}$/, '')
