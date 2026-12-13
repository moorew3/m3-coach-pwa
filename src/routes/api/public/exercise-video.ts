import { createFileRoute } from "@tanstack/react-router";
import { serveExerciseVideo } from "@/server/exercise-video";

export const Route = createFileRoute("/api/public/exercise-video")({
  server: {
    handlers: {
      GET: ({ request }) => serveExerciseVideo(request),
      HEAD: ({ request }) => serveExerciseVideo(request),
    },
  },
});
