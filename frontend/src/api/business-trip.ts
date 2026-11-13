import { getData, postData } from './http'
import type { PageResult } from '../types/api'

export interface BusinessTripRequest {
  businessType: string
  departureCity: string
  destinationCity: string
  startTime: string
  endTime: string
  estimatedAmount: string | null
  purpose: string
  remark: string | null
  requestId: string
}
export interface BusinessTripSummary {
  applicationId: string
  applicantName: string
  departureCity: string
  destinationCity: string
  startTime: string
  endTime: string
  purpose: string
  status: string
  taskId: string | null
  handledAction?: string
}
export interface BusinessTripDone {
  application: BusinessTripSummary
  taskId: string
  action: string
  handledAt: string
  comment: string | null
}
export interface BusinessTripDetail {
  application: BusinessTripSummary
  estimatedAmount: number | null
  remark: string | null
  history: Array<{action: string; actorName: string; nodeName: string | null; occurredAt: string; comment: string | null}>
  currentTaskId: string | null
  allowedActions: string[]
}
export function submitTrip(request: BusinessTripRequest) {
  return postData<{applicationId: string; submittedAt: string}>('/v1/business-trips', request)
}
export function getTrips(scope: 'mine' | 'todo', page: number, size: number) {
  return getData<PageResult<BusinessTripSummary>>(`/v1/business-trips${scope === 'todo' ? '/todo' : ''}`, { params: { page, size } })
}
export function getDoneTrips(page: number, size: number) {
  return getData<PageResult<BusinessTripDone>>('/v1/business-trips/done', { params: { page, size } })
}
export function getTrip(id: string) {
  return getData<BusinessTripDetail>(`/v1/business-trips/${encodeURIComponent(id)}`)
}
export function decideTrip(taskId: string, action: 'APPROVE' | 'REJECT', comment: string) {
  return postData<void>(`/v1/business-trips/tasks/${encodeURIComponent(taskId)}/complete`, { action, comment })
}
export function withdrawTrip(id: string) {
  return postData<void>(`/v1/business-trips/${encodeURIComponent(id)}/withdraw`, {})
}
