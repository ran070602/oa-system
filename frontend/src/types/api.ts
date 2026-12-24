export interface ApiResponse<T> {
  code: string
  message: string
  data: T
  traceId?: string
}

export interface PageResult<T> {
  page: number
  size: number
  total: number
  records: T[]
}
