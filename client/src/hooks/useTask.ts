import { useState, useEffect, useRef, useCallback } from 'react';
import type { Task, TaskDetail } from '../types';
import { fetchTasks, fetchTask, createTask, deleteTask, retryTask } from '../api';

export function useTasks(pageSize: number = 20) {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pagination, setPagination] = useState({
    current: 1,
    pageSize,
    total: 0,
  });
  const loadPageSeqRef = useRef(0);

  const loadPage = useCallback(async (page: number, size?: number) => {
    const requestSeq = ++loadPageSeqRef.current;
    setLoading(true);
    setError(null);
    try {
      const data = await fetchTasks({ page, pageSize: size || pagination.pageSize });
      if (requestSeq !== loadPageSeqRef.current) {
        return; // a newer request has been issued; drop this stale response
      }
      setTasks(data.tasks);
      setPagination({
        current: data.pagination.page,
        pageSize: data.pagination.pageSize,
        total: data.pagination.total,
      });
    } catch (err) {
      if (requestSeq === loadPageSeqRef.current) {
        setError((err as Error).message || '加载任务列表失败');
      }
    } finally {
      if (requestSeq === loadPageSeqRef.current) {
        setLoading(false);
      }
    }
  }, [pagination.pageSize]);

  useEffect(() => {
    loadPage(1);
  }, []);

  const refetch = () => {
    loadPage(pagination.current);
  };

  const handleCreate = async (data: Parameters<typeof createTask>[0]) => {
    await createTask(data);
    refetch();
  };

  const handleDelete = async (id: string) => {
    await deleteTask(id);
    refetch();
  };

  const handleRetry = async (id: string) => {
    await retryTask(id);
    refetch();
  };

  return { tasks, loading, error, pagination, loadPage, refetch, handleCreate, handleDelete, handleRetry };
}

export function useTaskDetail(id: string, pollInterval: number = 3000) {
  const [detail, setDetail] = useState<TaskDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const pollingRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  const fetchData = useCallback(async () => {
    if (isRefreshing) return;

    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    abortControllerRef.current = new AbortController();

    setIsRefreshing(true);
    try {
      const data = await fetchTask(id);
      setDetail(data);
      setLoading(false);
    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        console.error('获取任务详情失败:', err);
      }
    } finally {
      setIsRefreshing(false);
    }
  }, [id, isRefreshing]);

  useEffect(() => {
    fetchData();

    return () => {
      if (pollingRef.current) {
        clearInterval(pollingRef.current);
      }
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
    };
  }, [id]);

  const refetch = useCallback(() => {
    fetchData();
  }, [fetchData]);

  useEffect(() => {
    if (detail?.task?.status !== 'done' && detail?.task?.status !== 'error' && detail?.task?.status !== 'pending') {
      pollingRef.current = setInterval(() => {
        fetchData();
      }, pollInterval);

      return () => {
        if (pollingRef.current) {
          clearInterval(pollingRef.current);
        }
      };
    }
  }, [detail?.task?.status, pollInterval, fetchData]);

  return { detail, loading, refetch };
}
