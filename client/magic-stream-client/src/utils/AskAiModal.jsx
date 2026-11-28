import { useState } from "react";
import Dialog from "../components/common/Dialog";
import useAxiosPrivate from "../hook/UseAxiosPrivate";
import "../styling/AI_related.css";

const AskAiBtn = ({ onAdded }) => {
  const EXAMPLES = [
    "Give me details for the Fast & Furious series",
    "Movie Info of John Wick Chapter 2",
    "All Marvel Spider-Man movies",
    "Christopher Nolan's top 5 movies",
  ];

  const [show, setShow] = useState(false);
  const [prompt, setPrompt] = useState("");
  const [loading, setLoading] = useState(false);
  const [showExamples, setShowExamples] = useState(true);
  const [result, setResult] = useState(null); // { ids: [{}] } | { error: string }

  const axiosPrivate = useAxiosPrivate();

  const handleClose = () => {
    setShow(false);
    setPrompt("");
    setShowExamples(true);
    setResult(null);
  };

  const handleGenerate = async () => {
    if (!prompt.trim()) return;
    setLoading(true);
    setResult(null);
    setShowExamples(true);

    try {
      const res = await axiosPrivate.post("/ai/imdb", {
        prompt: prompt.trim(),
      });

      const data = res.data;

      if (data.error || !data.ids?.length) {
        setResult({ error: true });
      } else {
        setResult({ ids: data.ids });
        setShowExamples(false);
      }
    } catch {
      setResult({ error: true });
    } finally {
      setLoading(false);
    }
  };

  // const handleUseIds = async () => {
  //   setLoading(true);
  //   try {
  //     const movieDetails = result.ids.map((movie) => ({
  //       movie_name: movie.movie_name,
  //       movie_year: String(movie.year ?? ""),
  //     }));

  //     const response = await axiosPrivate.post("/addmovieai", {
  //       movie_details: movieDetails,
  //     });
  //     onAdded?.(response.data);
  //     handleClose();
  //   } catch (error) {
  //     setResult((prev) => ({
  //       ...prev,
  //       addError: true,
  //     }));
  //     console.log(error);
  //   } finally {
  //     setLoading(false);
  //   }
  // };

  const handleUseIds = async () => {
    const movieDetails = result.ids.map((m) => ({
      movie_name: m.movie_name,
      movie_year: String(m.year ?? ""),
    }));
    handleClose(); // close immediately
    try {
      const response = await axiosPrivate.post("/addmovieai", {
        movie_details: movieDetails,
      });
      onAdded?.(response.data);
    } catch (error) {
      console.log(error);
    }
  };

  return (
    <>
      <button
        type="button"
        className="btn-ask-ai"
        onClick={(e) => {
          e.preventDefault();
          setShow(true);
        }}
      >
        <span className="ask-ai-icon">✦</span> Ask AI
      </button>

      {show && (
        <Dialog
          title="AI Movie(s) Finder"
          subtitle="Describe the movies you want and AI will find the movie details for you."
          size="md"
          className="ai-dialog"
          media={
            <span className="dlg-icon ai-dlg-icon" aria-hidden="true">
              ✦
            </span>
          }
          onRequestClose={handleClose}
          footer={
            result?.ids?.length > 0 && (
              <>
                <div className="dlg-spacer" />
                <button type="button" className="dlg-btn dlg-btn-ghost" onClick={handleClose}>
                  Cancel
                </button>
                <button
                  type="button"
                  className="dlg-btn dlg-btn-primary"
                  onClick={handleUseIds}
                  disabled={loading}
                >
                  Add {result.ids.length > 1 ? `these ${result.ids.length} movies` : "this movie"} →
                </button>
              </>
            )
          }
        >
          {/* Examples */}
          {showExamples && (
            <div id="example-section">
              <p className="ai-section-label">Try an example</p>
              <div className="ai-examples">
                {EXAMPLES.map((ex) => (
                  <button
                    type="button"
                    key={ex}
                    className="ai-example-chip"
                    onClick={() => setPrompt(ex)}
                  >
                    {ex}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Prompt input */}
          <textarea
            className="ai-prompt-input"
            rows={3}
            aria-label="Describe the movies you want"
            placeholder="e.g. Give me details for the Mission Impossible series..."
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={(e) =>
              e.key === "Enter" &&
              !e.shiftKey &&
              (e.preventDefault(), handleGenerate())
            }
          />

          {/* Generate button */}
          <button
            type="button"
            className="btn-ai-generate"
            onClick={handleGenerate}
            disabled={loading || !prompt.trim()}
          >
            {loading ? (
              <>
                <span
                  className="spinner-border spinner-border-sm me-2"
                  role="status"
                  aria-hidden="true"
                />
                Thinking...
              </>
            ) : (
              <>
                <span className="ask-ai-icon">✦</span> Bring Details
              </>
            )}
          </button>

          {/* Result */}
          {result?.ids && (
            <div className="ai-result-box" aria-live="polite">
              <p className="ai-section-label">
                Found {result.ids.length} movie
                {result.ids.length !== 1 ? "s" : ""}
              </p>
              <div className="ai-movie-list">
                {result.ids.map((id) => (
                  <div key={id.movie_name} className="ai-movie-row">
                    <div className="ai-movie-info">
                      <span className="ai-movie-name">
                        {id.movie_name || "Unknown"}
                      </span>
                      <span className="ai-movie-year">{id.year}</span>
                    </div>
                    <div className="d-flex">
                      <span className="ai-id-pill">
                        <a
                          href={`https://www.google.com/search?q=${encodeURIComponent(`site:imdb.com/title/ ${id.movie_name} ${id.year ?? ""}`)}&btnI=1`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="ai-verify-link"
                        >
                          Verify?
                        </a>
                      </span>
                      <button
                        type="button"
                        className="ai-remove-btn"
                        onClick={() =>
                          setResult((prev) => ({
                            ...prev,
                            ids: prev.ids.filter(
                              (_id) => _id.movie_name !== id.movie_name,
                            ),
                          }))
                        }
                        aria-label={`Remove ${id.movie_name}`}
                      >
                        ×
                      </button>
                    </div>
                  </div>
                ))}
              </div>
              <div className="ai-context-box">
                Not Satisfied ? Try adding more Context like
                <em> Year, Genre, Cast, etc</em>
              </div>
            </div>
          )}

          {result?.error && (
            <div className="ai-error-box" role="alert">
              Uh oh — couldn't find valid movie details. Try rephrasing, e.g.{" "}
              <em>"IMDB IDs for the Avengers movies"</em>.
            </div>
          )}
          {result?.addError && (
            <div className="ai-error-box" role="alert">
              Could not add the selected movies. Please try again.
            </div>
          )}
        </Dialog>
      )}
    </>
  );
};

export default AskAiBtn;
