/**
 * 统一 API 响应格式工具
 * 参考: DEVELOPMENT_GUIDE.md 8.2 API 响应格式
 */

export interface ApiResponse<T = unknown> {
  success: boolean;
  data?: T;
  error?: string;
  message?: string;
  details?: unknown;
  meta?: {
    total?: number;
    page?: number;
    pageSize?: number;
    [key: string]: unknown;
  };
}

export function successResponse<T>(data: T, meta?: ApiResponse['meta']): ApiResponse<T> {
  const response: ApiResponse<T> = {
    success: true,
    data,
  };
  if (meta) {
    response.meta = meta;
  }
  return response;
}

export function errorResponse(
  error: string,
  message: string,
  details?: unknown
): ApiResponse {
  const response: ApiResponse = {
    success: false,
    error,
    message,
  };
  if (details) {
    response.details = details;
  }
  return response;
}
