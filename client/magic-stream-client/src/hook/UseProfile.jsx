import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import useAxiosPrivate from "./UseAxiosPrivate";
import UseAuth from "./UseAuth";

// Every profile query lives under ["profile", ...] so one invalidation refreshes them all.
export const profileKeys = {
  all: ["profile"],
  overview: ["profile", "overview"],
  reviews: ["profile", "reviews"],
  history: ["profile", "history"],
  sessions: ["profile", "sessions"],
};

const API_BASE = import.meta.env.VITE_API_BASE_URL;

export const avatarUrl = (avatarId) =>
  avatarId ? `${API_BASE}/avatars/${avatarId}` : null;

export const apiError = (err, fallback) =>
  err?.response?.data?.error || fallback;

export const useProfileOverview = () => {
  const axiosPrivate = useAxiosPrivate();
  const { auth } = UseAuth();
  return useQuery({
    queryKey: profileKeys.overview,
    queryFn: () => axiosPrivate.get("/profile/overview").then((r) => r.data),
    enabled: Boolean(auth),
    staleTime: 60 * 1000,
  });
};

// Mutations that return the updated user: refresh the logged-in user everywhere (navbar etc.).
const useUserMutation = (fn) => {
  const qc = useQueryClient();
  const { setAuth } = UseAuth();
  return useMutation({
    mutationFn: fn,
    onSuccess: (user) => {
      if (user?.user_id) setAuth((prev) => ({ ...prev, ...user }));
      qc.invalidateQueries({ queryKey: profileKeys.all });
    },
  });
};

export const useUpdateProfile = () => {
  const axiosPrivate = useAxiosPrivate();
  return useUserMutation((body) =>
    axiosPrivate.patch("/profile", body).then((r) => r.data),
  );
};

export const useUpdatePreferences = () => {
  const axiosPrivate = useAxiosPrivate();
  return useUserMutation((body) =>
    axiosPrivate.patch("/profile/preferences", body).then((r) => r.data),
  );
};

export const useUploadAvatar = () => {
  const axiosPrivate = useAxiosPrivate();
  const qc = useQueryClient();
  const { setAuth } = UseAuth();
  return useMutation({
    mutationFn: (blob) => {
      const form = new FormData();
      form.append("avatar", blob, "avatar.jpg");
      return axiosPrivate
        .post("/profile/avatar", form, {
          headers: { "Content-Type": "multipart/form-data" },
        })
        .then((r) => r.data);
    },
    onSuccess: ({ avatar_id }) => {
      setAuth((prev) => ({ ...prev, avatar_id }));
      qc.invalidateQueries({ queryKey: profileKeys.all });
    },
  });
};

export const useDeleteAvatar = () => {
  const axiosPrivate = useAxiosPrivate();
  const qc = useQueryClient();
  const { setAuth } = UseAuth();
  return useMutation({
    mutationFn: () =>
      axiosPrivate.delete("/profile/avatar").then((r) => r.data),
    onSuccess: () => {
      setAuth((prev) => ({ ...prev, avatar_id: undefined }));
      qc.invalidateQueries({ queryKey: profileKeys.all });
    },
  });
};

export const useChangePassword = () => {
  const axiosPrivate = useAxiosPrivate();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body) =>
      axiosPrivate.post("/profile/password", body).then((r) => r.data),
    onSuccess: () => qc.invalidateQueries({ queryKey: profileKeys.sessions }),
  });
};

export const useMyReviewsList = () => {
  const axiosPrivate = useAxiosPrivate();
  return useInfiniteQuery({
    queryKey: profileKeys.reviews,
    queryFn: ({ pageParam }) =>
      axiosPrivate
        .get("/profile/reviews", { params: { page: pageParam, limit: 10 } })
        .then((r) => r.data),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.hasMore ? last.page + 1 : undefined),
  });
};

export const useWatchHistory = () => {
  const axiosPrivate = useAxiosPrivate();
  return useInfiniteQuery({
    queryKey: profileKeys.history,
    queryFn: ({ pageParam }) =>
      axiosPrivate
        .get("/history", {
          params: { limit: 24, cursor: pageParam || undefined },
        })
        .then((r) => r.data),
    initialPageParam: "",
    getNextPageParam: (last) => (last.hasMore ? last.nextCursor : undefined),
  });
};

export const useRemoveFromHistory = () => {
  const axiosPrivate = useAxiosPrivate();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (imdbId) =>
      axiosPrivate.delete(`/history/${imdbId}`).then((r) => r.data),
    onSuccess: () => qc.invalidateQueries({ queryKey: profileKeys.all }),
  });
};

export const useSessions = () => {
  const axiosPrivate = useAxiosPrivate();
  return useQuery({
    queryKey: profileKeys.sessions,
    queryFn: () =>
      axiosPrivate.get("/profile/sessions").then((r) => r.data.sessions),
  });
};

export const useRevokeSession = () => {
  const axiosPrivate = useAxiosPrivate();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id) =>
      axiosPrivate.delete(`/profile/sessions/${id}`).then((r) => r.data),
    onSuccess: () => qc.invalidateQueries({ queryKey: profileKeys.sessions }),
  });
};

export const useLogoutAll = () => {
  const axiosPrivate = useAxiosPrivate();
  return useMutation({
    mutationFn: () => axiosPrivate.post("/logout-all").then((r) => r.data),
  });
};
