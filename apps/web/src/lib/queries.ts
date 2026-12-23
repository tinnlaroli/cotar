import {
  exportSummary, meResponse, pairsResponse, photosResponse, projectDetail, projectsResponse, publicProject, purchasesResponse, shareResponse, stageDetail, trashResponse,
  type PhotoType,
} from '@cotar/shared';
import { infiniteQueryOptions, queryOptions } from '@tanstack/react-query';
import { api } from './api.ts';

const id = encodeURIComponent;

export const meQuery = queryOptions({ queryKey: ['me'], queryFn: () => api(meResponse, 'GET', '/me') });
export const projectsQuery = queryOptions({
  queryKey: ['data', 'projects'], queryFn: () => api(projectsResponse, 'GET', '/projects'),
});
export const projectQuery = (projectId: string) => queryOptions({
  queryKey: ['data', 'project', projectId], queryFn: () => api(projectDetail, 'GET', `/projects/${id(projectId)}`),
});
export const stageQuery = (stageId: string) => queryOptions({
  queryKey: ['data', 'stage', stageId], queryFn: () => api(stageDetail, 'GET', `/stages/${id(stageId)}`),
});
export const pairsQuery = (stageId: string) => queryOptions({
  queryKey: ['data', 'pairs', stageId], queryFn: () => api(pairsResponse, 'GET', `/stages/${id(stageId)}/pairs`),
});
export const purchasesQuery = (projectId: string) => queryOptions({
  queryKey: ['data', 'purchases', projectId], queryFn: () => api(purchasesResponse, 'GET', `/projects/${id(projectId)}/purchases`),
});
export const shareQuery = (projectId: string) => queryOptions({
  queryKey: ['data', 'share', projectId], queryFn: () => api(shareResponse, 'GET', `/projects/${id(projectId)}/share`),
});
export const exportQuery = (projectId: string) => queryOptions({
  queryKey: ['data', 'export', projectId], queryFn: () => api(exportSummary, 'GET', `/projects/${id(projectId)}/export/summary`),
});
export const publicQuery = (token: string) => queryOptions({
  queryKey: ['public', token], queryFn: () => api(publicProject, 'GET', `/public/share/${id(token)}`),
});
export const trashQuery = queryOptions({ queryKey: ['data', 'trash'], queryFn: () => api(trashResponse, 'GET', '/trash') });
export const photosQuery = (stageId: string, type: PhotoType) => infiniteQueryOptions({
  queryKey: ['data', 'photos', stageId, type],
  initialPageParam: null as string | null,
  queryFn: ({ pageParam }) => api(photosResponse, 'GET',
    `/stages/${id(stageId)}/photos?type=${type}${pageParam ? `&cursor=${id(pageParam)}` : ''}`),
  getNextPageParam: (page) => page.nextCursor,
});
