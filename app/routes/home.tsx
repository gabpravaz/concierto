import type { Route } from "./+types/home";

export function meta({}: Route.MetaArgs) {
  return [
    { title: "concierto" },
    { name: "description", content: "Start a new project with concierto." },
  ];
}

export default function Home() {
  return (
    <main className="home">
      <div className="home-content">
        <h1>concierto</h1>
        <label className="sr-only" htmlFor="project-name">
          Start new project
        </label>
        <input
          id="project-name"
          type="text"
          placeholder="Start new project"
          autoComplete="off"
        />
      </div>
    </main>
  );
}
