import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import apiwocredential from "../api/axiosConfigwocredential";
import useAxiosPrivate from "./UseAxiosPrivate";
import UseAuth from "./UseAuth";

const PAGE_SIZE = 10;

export const reviewKeys = {
  all: (imdbId) => ["reviews", imdbId],
  list: (imdbId, sort, rating) => ["reviews", imdbId, sort, rating],
  mine: (imdbId, userId) => ["myReview", imdbId, userId],
};

// Written reviews for a movie, newest/highest/lowest first, optionally one star level only.
export const useMovieReviews = (imdbId, { sort = "recent", rating = 0 } = {}) =>
  useInfiniteQuery({
    queryKey: reviewKeys.list(imdbId, sort, rating),
    queryFn: ({ pageParam }) =>
      apiwocredential
        .get(`/movie/${imdbId}/reviews`, {
          params: { sort, rating, page: pageParam, limit: PAGE_SIZE },
        })
        .then((r) => r.data),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.hasMore ? last.page + 1 : undefined),
    enabled: Boolean(imdbId),
    staleTime: 60 * 1000,
  });

// The logged-in user's own review of a movie (null if none). Keyed by user so switching
// accounts never shows someone else's review.
export const useMyReview = (imdbId) => {
  const axiosPrivate = useAxiosPrivate();
  const { auth } = UseAuth();

  return useQuery({
    queryKey: reviewKeys.mine(imdbId, auth?.user_id),
    queryFn: () =>
      axiosPrivate
        .get(`/movie/${imdbId}/reviews/me`)
        .then((r) => r.data.review ?? null),
    enabled: Boolean(auth && imdbId),
    staleTime: 5 * 60 * 1000,
  });
};

// Keep the cached movie in sync so the community score updates instantly.
const setMovieCommunityRating = (qc, imdbId, community) => {
  qc.setQueryData(["movie", imdbId], (old) =>
    old ? { ...old, community_rating: community ?? undefined } : old,
  );
};

export const useSaveReview = (imdbId) => {
  const axiosPrivate = useAxiosPrivate();
  const { auth } = UseAuth();
  const qc = useQueryClient();

  return useMutation({
    mutationFn: ({ rating, text }) =>
      axiosPrivate
        .put(`/movie/${imdbId}/reviews/me`, { rating, text })
        .then((r) => r.data),
    onSuccess: (data) => {
      qc.setQueryData(reviewKeys.mine(imdbId, auth?.user_id), data.review);
      setMovieCommunityRating(qc, imdbId, data.community_rating);
      qc.invalidateQueries({ queryKey: reviewKeys.all(imdbId) });
      qc.invalidateQueries({ queryKey: ["profile"] });
    },
  });
};

export const useDeleteReview = (imdbId) => {
  const axiosPrivate = useAxiosPrivate();
  const { auth } = UseAuth();
  const qc = useQueryClient();

  return useMutation({
    mutationFn: () =>
      axiosPrivate.delete(`/movie/${imdbId}/reviews/me`).then((r) => r.data),
    onSuccess: (data) => {
      qc.setQueryData(reviewKeys.mine(imdbId, auth?.user_id), null);
      setMovieCommunityRating(qc, imdbId, data.community_rating);
      qc.invalidateQueries({ queryKey: reviewKeys.all(imdbId) });
      qc.invalidateQueries({ queryKey: ["profile"] });
    },
  });
};

// Admin only: the editorial review. The server derives the editorial ranking from it.
export const useSaveEditorialReview = (imdbId) => {
  const axiosPrivate = useAxiosPrivate();
  const qc = useQueryClient();

  return useMutation({
    mutationFn: (adminReview) =>
      axiosPrivate
        .post(`/updatereview/${imdbId}`, { admin_review: adminReview })
        .then((r) => r.data),
    onSuccess: (data) => {
      qc.setQueryData(["movie", imdbId], (old) =>
        old
          ? {
              ...old,
              admin_review: data.admin_review,
              ranking: { ...old.ranking, ranking_name: data.ranking_name },
            }
          : old,
      );
    },
  });
};

export const apiErrorMessage = (err, fallback) =>
  err?.response?.data?.error || fallback;
