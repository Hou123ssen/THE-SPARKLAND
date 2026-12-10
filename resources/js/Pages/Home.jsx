import Navbar from "../Components/Navbar.jsx";
import HomeHero from "../Sections/HomeV2/HomeHero.jsx";
import StartExploring from "../Sections/HomeV2/StartExploring.jsx";

export default function Home({ home }) {
  return (
    <div className="home-v2-page">
      <Navbar />
      <main id="main-content" className="mx-auto w-full max-w-[1360px] px-4 pt-[76px] sm:px-6 lg:px-10">
        <HomeHero hero={home?.hero} />
        <StartExploring section={home?.startExploring} />
      </main>
    </div>
  );
}
