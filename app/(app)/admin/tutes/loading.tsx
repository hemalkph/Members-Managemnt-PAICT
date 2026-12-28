import { Folder } from "@/components/paper/folder";
import "@/components/tutes/desk/desk.css";

/** Empty folders over an empty shelf, until the page has its numbers. */
export default function TutesLoading() {
  return (
    <div className="tt-desk" role="status" aria-label="Opening Tute stock">
      <header className="tt-head">
        <h1>Tute stock</h1>
      </header>
      <div className="tt-folders opacity-40">
        {[290, 80, 18, 200, 245, 130, 52, 342].map((hue) => (
          <Folder key={hue} hue={hue} books={[]} />
        ))}
      </div>
    </div>
  );
}
