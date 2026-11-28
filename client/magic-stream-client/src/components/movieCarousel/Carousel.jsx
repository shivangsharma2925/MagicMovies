import React from "react";

export const Carousel = ({ heroMovies = {}, preferredSection = "" }) => {
  /* based on Ranking */
  const mustWatch = heroMovies?.excellent ?? [];
  const goodWatch = heroMovies?.good ?? [];
  const okayWatch = heroMovies?.okay ?? [];

  /* based on release date */
  const newRelease = heroMovies?.newRelease ?? [];

  const nonGenreKeys = ["excellent", "good", "okay", "newRelease"];

  /* based on Genres */
  // Object.entries() converts an object into an array of key-value pairs.
  // Eg:) const heroMovies = {
  //        Action: [movie1, movie2, movie3, movie4, movie5],
  //        Comedy: [movie6, movie7],
  //      };
  //      To
  //      [
  //        ["Action", [movie1, movie2, movie3, movie4, movie5]],
  //        ["Comedy", [movie6, movie7]],
  //      ]
  const genres = Object.entries(heroMovies).filter(([genreName, movies]) => {
    return (!nonGenreKeys.includes(genreName) && Array.isArray(movies) && movies.length > 3);
  });

  const carouselSections = [
    { title: "🏆 Excellent", section: "Excellent", movies: mustWatch },
    { title: "👍 Good Picks", section: "Good", movies: goodWatch },
    { title: "🎭 Okay Watches", section: "Okay", movies: okayWatch },
    { title: "✨ Recently Added", section: "newRelease", movies: newRelease },
    ...genres.map(([genreName, movies]) => ({
      title: `🎬 ${genreName}`,
      section: genreName,
      movies,
    })),
  ];

  // The user's preferred category (Profile → Preferences) goes first.
  if (preferredSection) {
    const i = carouselSections.findIndex((c) => c.section === preferredSection);
    //unshift inserts elements at the beginning of an array.
    //here splice removes one element from the array at index i and returns the removed element inside a new array.
    if (i > 0) carouselSections.unshift(...carouselSections.splice(i, 1));
  }

  return carouselSections;
};
