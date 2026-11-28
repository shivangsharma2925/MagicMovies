import { Route, Routes, useLocation } from "react-router-dom";
import { lazy, Suspense } from "react";

import Header from "./components/navbar/NavBar";
import AuthHeader from "./components/navbar/AuthHeader";
import Footer from "./components/footer/Footer";
import Home from "./components/home/Home";
import Layout from "./components/Layout";
import UseAuth from "./hook/UseAuth";
import RequiredAuth from "./components/RequiredAuth";
import Spinner from "./utils/Spinner";

// Public pages
const MovieDetails = lazy(() => import("./components/movie/MovieDetails"));
const Register = lazy(() => import("./components/regsiter/Regsiter"));
const Login = lazy(() => import("./components/login/Login"));
const VerifyEmail = lazy(() => import("./components/verifyEmail/VerifyEmail"));
const ResetPassword = lazy(
  () => import("./components/resetPassword/ResetPassword"),
);
const CategoryMovies = lazy(
  () => import("./components/categoryMovies/CategoryMovies"),
);

// Protected pages
const Recommended = lazy(() => import("./components/recommended/Recommended"));
const WatchlistPage = lazy(
  () => import("./components/Watchlist/WatchlistPage"),
);
const Review = lazy(() => import("./components/review/AdminReview"));
const StreamMovie = lazy(() => import("./components/stream/StreamMovie"));
const AddMovie = lazy(() => import("./components/addMovies/AddMovie"));
const DeleteAccount = lazy(
  () => import("./components/deleteAccount/DeleteAccount"),
);
const ProfileLayout = lazy(() => import("./components/profile/ProfileLayout"));
const ProfileOverview = lazy(() => import("./components/profile/ProfileOverview"));
const PersonalInfo = lazy(() => import("./components/profile/PersonalInfo"));
const MyMovies = lazy(() => import("./components/profile/MyMovies"));
const Preferences = lazy(() => import("./components/profile/Preferences"));
const Security = lazy(() => import("./components/profile/Security"));

import "./App.css";

// Pages where the user is completing an account form: slim header + compact footer.
const AUTH_ROUTES = /^\/(login|register|reset-password|verify-email)(\/|$)/;
// The trailer player is full-focus: no footer.
const NO_FOOTER_ROUTES = /^\/stream\//;

function App() {
  const { loading } = UseAuth();
  const { pathname } = useLocation();
  const isAuthPage = AUTH_ROUTES.test(pathname);
  const hideFooter = NO_FOOTER_ROUTES.test(pathname);

  if (loading)
    return (
      <div>
        <Spinner />
      </div>
    );
  return (
    <>
      {isAuthPage ? <AuthHeader /> : <Header />}
      <Suspense fallback={<Spinner />}>
        <Routes>
          <Route path="/" element={<Layout />}>
            {/* Public routes */}
            <Route index element={<Home />} />

            <Route path="movie/detail/:imdbId" element={<MovieDetails />} />
            <Route path="register" element={<Register />} />
            <Route path="login" element={<Login />} />
            <Route path="verify-email/:userId" element={<VerifyEmail />} />
            <Route path="reset-password" element={<ResetPassword />} />
            <Route path="category/:title" element={<CategoryMovies />} />

            {/* Protected routes */}
            <Route element={<RequiredAuth />}>
              <Route path="recommended" element={<Recommended />} />
              <Route path="watchlist" element={<WatchlistPage />} />
              <Route path="review/:imdb_id" element={<Review />} />
              <Route path="stream/:title/:imdb_id" element={<StreamMovie />} />
              <Route path="admin/add-movie" element={<AddMovie />} />
              <Route path="account/delete" element={<DeleteAccount />} />
              <Route path="profile" element={<ProfileLayout />}>
                <Route index element={<ProfileOverview />} />
                <Route path="personal" element={<PersonalInfo />} />
                <Route path="movies" element={<MyMovies />} />
                <Route path="movies/:tab" element={<MyMovies />} />
                <Route path="preferences" element={<Preferences />} />
                <Route path="security" element={<Security />} />
              </Route>
            </Route>
          </Route>
        </Routes>
      </Suspense>
      {!hideFooter && <Footer compact={isAuthPage} />}
    </>
  );
}

export default App;
