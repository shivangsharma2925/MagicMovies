import { useCallback, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faCheck,
  faDesktop,
  faMoon,
  faSun,
} from "@fortawesome/free-solid-svg-icons";
import apiwocredential from "../../api/axiosConfigwocredential";
import UseAuth from "../../hook/UseAuth";
import useTheme from "../../hook/UseTheme";
import { apiError, useUpdatePreferences } from "../../hook/UseProfile";
import { LANGUAGES, RANKING_CATEGORIES } from "../../utils/profileUtils";
import Toast from "../review/Toast";

const THEMES = [
  { value: "dark", label: "Dark", icon: faMoon },
  { value: "light", label: "Light", icon: faSun },
  { value: "system", label: "System", icon: faDesktop },
];

const sameIds = (a, b) =>
  a.length === b.length && a.every((id) => b.includes(id));

export default function Preferences() {
  const { auth } = UseAuth();
  const { mode, setMode } = useTheme();
  const save = useUpdatePreferences();
  const [toast, setToast] = useState("");
  const clearToast = useCallback(() => setToast(""), []);
  const [error, setError] = useState("");

  const { data: genres = [], isLoading: genresLoading } = useQuery({
    queryKey: ["genres"],
    queryFn: () => apiwocredential.get("/genres").then((r) => r.data ?? []),
    staleTime: 60 * 60 * 1000,
  });

  const saved = useMemo(
    () => ({
      language: auth?.preferences?.language || "en",
      category: auth?.preferences?.default_category || "",
      genreIds: (auth?.favourite_genres ?? []).map((g) => g.genre_id),
    }),
    [auth],
  );

  // null = untouched (show the saved value)
  const [language, setLanguage] = useState(null);
  const [category, setCategory] = useState(null);
  const [genreIds, setGenreIds] = useState(null);

  const cur = {
    language: language ?? saved.language,
    category: category ?? saved.category,
    genreIds: genreIds ?? saved.genreIds,
  };
  const dirty =
    cur.language !== saved.language ||
    cur.category !== saved.category ||
    !sameIds(cur.genreIds, saved.genreIds);

  const toggleGenre = (id) => {
    setError("");
    setGenreIds((prev) => {
      const list = prev ?? saved.genreIds;
      return list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
    });
  };

  const reset = () => {
    setLanguage(null);
    setCategory(null);
    setGenreIds(null);
    setError("");
  };

  const submit = async (e) => {
    e.preventDefault();
    if (cur.genreIds.length === 0) {
      setError("Pick at least one genre so we can recommend movies for you.");
      return;
    }
    try {
      await save.mutateAsync({
        language: cur.language,
        default_category: cur.category,
        favourite_genres: genres.filter((g) =>
          cur.genreIds.includes(g.genre_id),
        ),
      });
      reset();
      setToast("✅ Preferences saved");
    } catch (err) {
      setError(apiError(err, "Couldn't save your preferences."));
    }
  };

  return (
    <div className="pf-page">
      <header className="pf-page-head">
        <h2>Preferences</h2>
        <p>Make Magic Stream feel like yours.</p>
      </header>

      <section className="pf-panel">
        <div className="pf-panel-head">
          <h3>Appearance</h3>
          <span className="pf-muted pf-small">Saved on this device</span>
        </div>
        <div className="pf-segment" role="radiogroup" aria-label="Theme">
          {THEMES.map((t) => (
            <button
              key={t.value}
              type="button"
              role="radio"
              aria-checked={mode === t.value}
              className={`pf-segment-btn ${mode === t.value ? "active" : ""}`}
              onClick={() => setMode(t.value)}
            >
              <FontAwesomeIcon icon={t.icon} /> {t.label}
            </button>
          ))}
        </div>
        <p className="pf-muted pf-small">
          System follows your device's light or dark setting.
        </p>
      </section>

      <form className="pf-panel" onSubmit={submit} noValidate>
        <div className="pf-panel-head">
          <h3>Browsing</h3>
          <span className="pf-muted pf-small">Saved to your account</span>
        </div>

        <div className="pf-form-grid">
          <div className="pf-input-wrap">
            <span>Language</span>
            <select
              className="pf-select"
              value={cur.language}
              onChange={(e) => setLanguage(e.target.value)}
            >
              {LANGUAGES.map((l) => (
                <option key={l.value} value={l.value}>
                  {l.label}
                </option>
              ))}
            </select>
            <small className="pf-muted">
              Magic Stream is in English for now. We'll use this as translations
              arrive.
            </small>
          {/* </label> */}
          </div>

          <div className="pf-input-wrap">
            <span>Default category</span>
            <select
              className="pf-select"
              value={cur.category}
              onChange={(e) => setCategory(e.target.value)}
            >
              <option value="">No preference</option>
              <optgroup label="Collections">
                {RANKING_CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </optgroup>
              {genres.length > 0 && (
                <optgroup label="Genres">
                  {genres.map((g) => (
                    <option key={g.genre_id} value={g.genre_name}>
                      🎬 {g.genre_name}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
            <small className="pf-muted">Shown first on the home page.</small>
          </div>
        </div>

        <fieldset className="pf-fieldset">
          <legend className="pf-legend">
            Favourite genres{" "}
            <span className="pf-muted pf-small">
              ({cur.genreIds.length} selected)
            </span>
          </legend>
          <p className="pf-muted pf-small">Used for your Recommended page.</p>
          <div className="pf-genre-chips">
            {genresLoading
              ? Array.from({ length: 8 }, (_, i) => (
                  <span key={i} className="pf-skel pf-genre-skel" />
                ))
              : genres.map((g) => {
                  const on = cur.genreIds.includes(g.genre_id);
                  return (
                    <button
                      key={g.genre_id}
                      type="button"
                      className={`pf-genre ${on ? "on" : ""}`}
                      aria-pressed={on}
                      onClick={() => toggleGenre(g.genre_id)}
                    >
                      {on && <FontAwesomeIcon icon={faCheck} />} {g.genre_name}
                    </button>
                  );
                })}
          </div>
        </fieldset>

        {error && (
          <div className="pf-inline-error" role="alert">
            {error}
          </div>
        )}

        <div className="pf-form-foot">
          {dirty && (
            <span className="pf-muted pf-small">You have unsaved changes</span>
          )}
          <div className="pf-foot-spacer" />
          <button
            type="button"
            className="pf-btn pf-btn-ghost"
            onClick={reset}
            disabled={!dirty || save.isPending}
          >
            Reset
          </button>
          <button
            type="submit"
            className="pf-btn pf-btn-primary"
            disabled={!dirty || save.isPending}
          >
            {save.isPending ? "Saving…" : "Save preferences"}
          </button>
        </div>
      </form>

      <Toast message={toast} onDone={clearToast} />
    </div>
  );
}
