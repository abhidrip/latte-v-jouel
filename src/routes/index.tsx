import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { Menu, X, Heart, ChevronLeft, ChevronRight } from "lucide-react";
import { useCart } from "../context/CartContext";
import { useAppReady } from "../context/AppReadyContext";
import { useWishlist } from "../context/WishlistContext";
import { Scene3D } from "../components/Scene3D";
import { LogoHero3D } from "../components/LogoHero3D";
import { useSiteContent } from "../hooks/useSiteContent";
import { useReviews } from "../hooks/useReviews";
import { useReels } from "../hooks/useReels";
import { useAlsoFeatured } from "../hooks/useAlsoFeatured";
import { useFeaturedPieces } from "../hooks/useFeaturedPieces";
import { useLuxuryPieces } from "../hooks/useLuxuryPieces";
import { DiscountBanner } from "../components/ui/DiscountBanner";
import { WHATSAPP_URL } from "../lib/constants";
import { useCategories, categoryLabel } from "../hooks/useCategories";
import heroVideoUrl from "../assets/hero-video.mp4?url";
const boothAsset = { url: "/lattev-booth.webp" };
const heroVideoAsset = { url: heroVideoUrl };
const logoAsset = { url: "/lattev_transparent.webp" };

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Lattév Jouel — Fine Contemporary Jewellery" },
      { name: "description", content: "Lattév Jouel: fine contemporary jewellery curated in India. Rings, cuffs, bangles, bracelets, pendants, and earrings." },
      { property: "og:title", content: "Lattév Jouel" },
      { property: "og:description", content: "Curated for the bold. Made to be worn." },
    ],
  }),
  component: Index,
});

function SplitText({ text, className }: { text: string; className?: string }) {
  return (
    <span className={className}>
      {text.split(" ").map((w, i) => (
        <span key={i} className="split-word" style={{ marginRight: "0.25em" }}>
          <span data-word>{w}</span>
        </span>
      ))}
    </span>
  );
}

// Self-hosted reel video player — IntersectionObserver-driven autoplay.
// preload="metadata" ensures enough data is buffered before .play() is called,
// preventing the "play interrupted" error that shows a browser play button.
function ReelVideo({ src, instagramUrl }: { src: string; instagramUrl: string }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [isHovered, setIsHovered] = useState(false);
  const playingRef = useRef(false);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const tryPlay = () => {
      if (playingRef.current) return;
      // Ensure metadata is loaded before calling play()
      const doPlay = () => {
        playingRef.current = true;
        video.play().catch(() => { playingRef.current = false; });
      };
      if (video.readyState >= 1) {
        doPlay();
      } else {
        video.load();
        video.addEventListener('loadedmetadata', doPlay, { once: true });
      }
    };

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          tryPlay();
        } else {
          video.pause();
          playingRef.current = false;
        }
      },
      { threshold: 0.25 }
    );

    observer.observe(video);
    return () => observer.disconnect();
  }, []);

  const handleMouseEnter = () => {
    setIsHovered(true);
    videoRef.current?.pause();
    playingRef.current = false;
  };
  const handleMouseLeave = () => {
    setIsHovered(false);
    videoRef.current?.play().catch(() => { });
  };

  return (
    <a
      href={instagramUrl}
      target="_blank"
      rel="noopener noreferrer"
      style={{ display: "block", textDecoration: "none" }}
      aria-label="Watch on Instagram"
    >
      <div
        className="reel-embed-container"
        style={{ position: "relative", aspectRatio: "9 / 16", overflow: "hidden", borderRadius: 18, cursor: "pointer" }}
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleMouseLeave}
      >
        <video
          ref={videoRef}
          src={src}
          muted
          loop
          playsInline
          preload="metadata"
          disablePictureInPicture
          // @ts-ignore
          x-webkit-airplay="deny"
          // @ts-ignore
          disableRemotePlayback
          style={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            objectFit: "cover",
            display: "block",
            transition: "filter 0.4s ease",
            filter: isHovered ? "brightness(0.65)" : "brightness(1)",
            // Hint GPU compositor for smooth playback
            willChange: "transform",
          }}
        />
        {/* Hover overlay */}
        {isHovered && (
          <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", pointerEvents: "none" }}>
            <div style={{ width: 52, height: 52, background: "rgba(255,255,255,0.15)", backdropFilter: "blur(8px)", border: "1px solid rgba(255,255,255,0.25)", borderRadius: "50%", display: "flex", alignItems: "center", justifyContent: "center" }}>
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                <rect x="2" y="2" width="20" height="20" rx="5" ry="5" />
                <circle cx="12" cy="12" r="4" />
                <circle cx="17.5" cy="6.5" r="0.5" fill="white" />
              </svg>
            </div>
          </div>
        )}
        <div style={{ position: "absolute", bottom: 0, left: 0, right: 0, height: "30%", background: "linear-gradient(to top, rgba(61,52,22,0.35), transparent)", pointerEvents: "none" }} />
      </div>
    </a>
  );
}

function InstagramReels() {
  const { data: reels = [] } = useReels();

  return (
    <div className="community-reels-grid">
      {reels.map((reel) => (
        <ReelVideo key={reel.id} src={reel.video_url} instagramUrl={reel.instagram_url} />
      ))}
    </div>
  );
}


// ── Also Featured On Section ──────────────────────────────────────
function AlsoFeaturedSection({ content }: { content: Record<string, string | undefined> }) {
  const { data: items = [] } = useAlsoFeatured();
  if (items.length === 0) return null;

  return (
    <section className="also-featured-section">
      <div className="also-featured-inner">
        <div style={{ textAlign: "center", marginBottom: "3.5rem" }}>
          <div className="uppercase tracking-luxe font-semibold" style={{ color: "var(--color-gold)", opacity: 0.8, fontSize: "0.75rem", marginBottom: "0.5rem" }}>In the Spotlight</div>
          <h2 style={{ fontFamily: "'Cormorant Garamond', serif", fontWeight: 400, fontSize: "clamp(2rem, 4vw, 3rem)", color: "var(--color-umber)", letterSpacing: "0.03em", margin: 0 }}>
            {content.also_featured_heading || "Also Featured On"}
          </h2>
          <p style={{ fontFamily: "'DM Sans', sans-serif", fontSize: "0.78rem", color: "var(--color-umber)", opacity: 0.5, marginTop: "0.75rem" }}>
            {content.also_featured_subheading || "Spotted on real people, real moments"}
          </p>
        </div>
        <div className="also-featured-cards">
          {items.map((item) => (
            <div key={item.id} className="also-featured-card">
              {/* Left — Person photo + name + description */}
              <div className="also-featured-person">
                <div className="also-featured-photo-wrap">
                  <img
                    src={item.photo_url}
                    alt={`${item.person_name} wearing Lattév Jouel`}
                    loading="lazy"
                    className="also-featured-photo"
                  />
                  <div className="also-featured-name-badge">
                    <span className="also-featured-name">{item.person_name}</span>
                    <span className="also-featured-desc">{item.description}</span>
                  </div>
                </div>
              </div>
              {/* Divider */}
              <div className="also-featured-divider" aria-hidden="true">
                <span className="also-featured-divider-dot" />
                <span className="also-featured-divider-line" />
                <span className="also-featured-divider-dot" />
              </div>
              {/* Right — Product */}
              <div className="also-featured-product">
                <div className="also-featured-product-img-wrap">
                  {item.product_img && item.product_img.startsWith('http') ? (
                    <img
                      src={item.product_img}
                      alt={item.product_name}
                      loading="lazy"
                      className="also-featured-product-img"
                    />
                  ) : (
                    <div className="also-featured-product-img also-featured-product-img--placeholder">
                      <span style={{ fontFamily: "'Cormorant Garamond', serif", fontSize: "0.8rem", color: "var(--color-gold)", opacity: 0.6 }}>Image coming soon</span>
                    </div>
                  )}
                </div>
                <div className="also-featured-product-info">
                  <div className="uppercase tracking-luxe" style={{ color: "var(--color-gold)", fontSize: "0.65rem", marginBottom: "0.35rem" }}>The Piece</div>
                  <div className="also-featured-product-name">{item.product_name}</div>
                  {item.product_price && (
                    <div className="also-featured-product-price">₹{item.product_price.toLocaleString('en-IN')}</div>
                  )}
                  {/* Link internally to the product page — never to external sites */}
                  {item.product_id ? (
                    <Link
                      to="/product/$id"
                      params={{ id: item.product_id }}
                      className="also-featured-shop-btn"
                    >
                      View This Piece
                    </Link>
                  ) : item.product_name ? (
                    <Link
                      to="/shop"
                      search={{ category: "all" }}
                      className="also-featured-shop-btn"
                    >
                      View This Piece
                    </Link>
                  ) : null}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

// ── Featured Pieces Slider ────────────────────────────────────────
// Shows products that have featured=true set via the admin app.
// Each card is a full-bleed image with name + price overlaid at the
// bottom, and a "View Piece" CTA that slides up on hover.
function FeaturedPiecesSection({ content }: { content: Record<string, string | undefined> }) {
  const { data: pieces = [] } = useFeaturedPieces();
  const sliderRef = useRef<HTMLDivElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const dragStart = useRef<{ x: number; scrollLeft: number } | null>(null);

  if (pieces.length === 0) return null;

  const scroll = (dir: "left" | "right") => {
    const el = sliderRef.current;
    if (!el) return;
    const cardW = (el.querySelector(".fp-card") as HTMLElement | null)?.offsetWidth ?? 280;
    el.scrollBy({ left: dir === "left" ? -(cardW + 20) : (cardW + 20), behavior: "smooth" });
  };

  // Mouse drag-to-scroll
  const onMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = sliderRef.current;
    if (!el) return;
    dragStart.current = { x: e.pageX - el.offsetLeft, scrollLeft: el.scrollLeft };
    setIsDragging(true);
  };
  const onMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!isDragging || !dragStart.current || !sliderRef.current) return;
    e.preventDefault();
    const x = e.pageX - sliderRef.current.offsetLeft;
    const walk = (x - dragStart.current.x) * 1.5;
    sliderRef.current.scrollLeft = dragStart.current.scrollLeft - walk;
  };
  const onMouseUp = () => { setIsDragging(false); dragStart.current = null; };

  return (
    <section className="featured-pieces-section">
      <div className="featured-pieces-inner">
        {/* Header row */}
        <div className="fp-header">
          <div>
            <div className="uppercase tracking-luxe font-semibold" style={{ color: "var(--color-gold)", opacity: 0.8, fontSize: "0.72rem", marginBottom: "0.5rem" }}>Curated Edit</div>
            <h2 className="fp-title">
              {content.featured_pieces_heading || "Featured Pieces"}
            </h2>
            <p className="fp-subtitle">
              {(content.featured_pieces_subheading && !content.featured_pieces_subheading.toLowerCase().includes("maison")) ? content.featured_pieces_subheading : "Our curated favourites"}
            </p>
          </div>
          {/* Nav arrows — desktop only */}
          <div className="fp-nav hidden md:flex">
            <button onClick={() => scroll("left")} className="fp-nav-btn" aria-label="Scroll left">
              <ChevronLeft size={16} strokeWidth={1.5} />
            </button>
            <button onClick={() => scroll("right")} className="fp-nav-btn" aria-label="Scroll right">
              <ChevronRight size={16} strokeWidth={1.5} />
            </button>
          </div>
        </div>

        {/* Slider track */}
        <div
          ref={sliderRef}
          className="fp-slider"
          style={{ userSelect: isDragging ? "none" : "auto" }}
          onMouseDown={onMouseDown}
          onMouseMove={onMouseMove}
          onMouseUp={onMouseUp}
          onMouseLeave={onMouseUp}
        >
          {pieces.map((piece) => (
            <Link
              key={piece.id}
              to="/product/$id"
              params={{ id: piece.id }}
              className="fp-card"
            >
              {/* Full-bleed image */}
              <div className="fp-card-img-wrap">
                {piece.img && piece.img.startsWith('http') ? (
                  <img
                    src={piece.img}
                    alt={piece.name}
                    loading="lazy"
                    className="fp-card-img"
                    draggable={false}
                  />
                ) : (
                  <div className="fp-card-img fp-card-img--placeholder">
                    <span style={{ fontFamily: "'Cormorant Garamond', serif", fontSize: "0.8rem", color: "var(--color-gold)", opacity: 0.55 }}>Image soon</span>
                  </div>
                )}
                {/* Gradient overlay — always visible at bottom */}
                <div className="fp-card-gradient" />
                {/* Hover CTA */}
                <div className="fp-card-hover-cta">View Piece →</div>
              </div>
              {/* Info strip below image */}
              <div className="fp-card-info">
                <div className="fp-card-name">{piece.name}</div>
                {piece.price && (
                  <div className="fp-card-price">₹{piece.price.toLocaleString('en-IN')}</div>
                )}
              </div>
            </Link>
          ))}
        </div>

        {/* Mobile hint */}
        <p className="fp-swipe-hint md:hidden">← Swipe to explore →</p>
      </div>
    </section>
  );
}


// ── Luxury Section ────────────────────────────────────────────────────
// Premium editorial-style showcase for luxury-flagged products.
// Full-width cards with cinematic imagery and glassmorphism info overlay.
function LuxurySection({ content }: { content: Record<string, string | undefined> }) {
  const { data: pieces = [] } = useLuxuryPieces();
  const sliderRef = useRef<HTMLDivElement>(null);

  if (pieces.length === 0) return null;

  const scroll = (dir: "left" | "right") => {
    const el = sliderRef.current;
    if (!el) return;
    const cardW = (el.querySelector(".luxury-card") as HTMLElement | null)?.offsetWidth ?? 400;
    el.scrollBy({ left: dir === "left" ? -(cardW + 24) : (cardW + 24), behavior: "smooth" });
  };

  return (
    <section className="luxury-section">
      <div className="luxury-inner">
        {/* Header */}
        <div className="luxury-header">
          <div className="uppercase tracking-luxe font-semibold" style={{ color: "var(--color-gold)", opacity: 0.8, fontSize: "0.72rem", marginBottom: "0.5rem" }}>
            {(content.luxury_kicker && content.luxury_kicker !== "Maison Sélection") ? content.luxury_kicker : "Home Edit"}
          </div>
          <h2 className="luxury-title font-display">
            {content.luxury_heading || "The Luxury Edit"}
          </h2>
          <p className="luxury-subtitle">
            {content.luxury_subheading || "Extraordinary pieces for extraordinary moments"}
          </p>
        </div>

        {/* Cards */}
        <div ref={sliderRef} className="luxury-slider">
          {pieces.map((piece) => (
            <Link
              key={piece.id}
              to="/product/$id"
              params={{ id: piece.id }}
              className="luxury-card"
            >
              <div className="luxury-card-img-wrap">
                {piece.img && piece.img.startsWith('http') ? (
                  <img
                    src={piece.img}
                    alt={piece.name}
                    loading="lazy"
                    className="luxury-card-img"
                    draggable={false}
                  />
                ) : (
                  <div className="luxury-card-img luxury-card-img--placeholder">
                    <span style={{ fontFamily: "'Cormorant Garamond', serif", fontSize: "0.9rem", color: "var(--color-gold)", opacity: 0.5 }}>Image soon</span>
                  </div>
                )}
                {/* Gradient overlay */}
                <div className="luxury-card-gradient" />
                {/* Info overlay */}
                <div className="luxury-card-info">
                  <div className="luxury-card-category">{piece.category}</div>
                  <div className="luxury-card-name">{piece.name}</div>
                  {piece.material && (
                    <div className="luxury-card-material">{piece.material}</div>
                  )}
                  {piece.price && (
                    <div className="luxury-card-price">
                      ₹{piece.price.toLocaleString('en-IN')}
                      {piece.was && (
                        <span className="luxury-card-was">₹{piece.was.toLocaleString('en-IN')}</span>
                      )}
                    </div>
                  )}
                  <span className="luxury-card-cta">Discover →</span>
                </div>
              </div>
            </Link>
          ))}
        </div>

        {/* Mobile hint */}
        <p className="luxury-swipe-hint md:hidden">← Swipe to explore →</p>
      </div>
    </section>
  );
}


function Index() {
  const heroRef = useRef<HTMLDivElement>(null);
  const heroTextRef = useRef<HTMLDivElement>(null);
  const heroVideoRef = useRef<HTMLVideoElement>(null);
  const navRef = useRef<HTMLElement>(null);

  const marqueeRef = useRef<HTMLDivElement>(null);
  const showcaseRef = useRef<HTMLElement>(null);
  const { count } = useCart();
  const { isAppReady } = useAppReady();
  const { count: wishlistCount } = useWishlist();
  const { data: content } = useSiteContent();
  const { data: reviews = [] } = useReviews();
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const safeContent: Record<string, string | undefined> = content ?? {};
  const navigate = useNavigate();
  const { data: dynamicCategories = ["all"] } = useCategories();
  const categorySlugs = dynamicCategories.filter((c) => c !== "all");

  // Belt-and-suspenders video play strategy:
  // Ensures video autoplays silently without any play button prompt on mobile (iOS/Android)
  useEffect(() => {
    const video = heroVideoRef.current;
    if (!video) return;

    video.muted = true;
    video.defaultMuted = true;
    video.playsInline = true;
    video.setAttribute('playsinline', '');
    video.setAttribute('webkit-playsinline', '');

    const tryPlay = () => {
      const p = video.play();
      if (p !== undefined) {
        p.catch(() => {
          // If browser policy delays autoplay (e.g. low-power mode),
          // automatically unlock on the user's first touch/scroll anywhere without displaying a play button
          const unlock = () => {
            if (video) {
              video.muted = true;
              video.play().catch(() => { });
            }
          };
          window.addEventListener('touchstart', unlock, { once: true, passive: true });
          window.addEventListener('scroll', unlock, { once: true, passive: true });
          window.addEventListener('pointerdown', unlock, { once: true, passive: true });
        });
      }
    };

    if (video.readyState >= 2) {
      tryPlay();
    } else {
      video.addEventListener('loadedmetadata', tryPlay, { once: true });
      video.addEventListener('canplay', tryPlay, { once: true });
      video.load();
    }
  }, [isAppReady]);


  // GSAP + Lenis — performance-optimised setup
  useEffect(() => {
    const isMobile = window.matchMedia('(max-width: 768px)').matches;
    let cleanup = () => { };
    (async () => {
      const [{ default: gsap }, { ScrollTrigger }, { default: Lenis }] = await Promise.all([
        import('gsap'),
        import('gsap/ScrollTrigger'),
        import('lenis'),
      ]);
      gsap.registerPlugin(ScrollTrigger);

      document.body.classList.add('gsap-ready');

      // Connect Lenis to GSAP's ticker — eliminates the double-RAF loop
      // that was causing jitter (manual raf fn + gsap internal ticker).
      const lenis = new Lenis({ duration: 1.2, smoothWheel: true });
      const lenisTickerCb = (time: number) => lenis.raf(time * 1000);
      gsap.ticker.add(lenisTickerCb);
      gsap.ticker.lagSmoothing(500, 33);
      lenis.on('scroll', ScrollTrigger.update);

      // Word reveals — skip on mobile to cut ScrollTrigger count by ~60%
      if (!isMobile) {
        gsap.utils.toArray<HTMLElement>('[data-word]').forEach((w) => {
          gsap.fromTo(w, { yPercent: 110, opacity: 0 }, {
            yPercent: 0, opacity: 1, duration: 1, ease: 'expo.out',
            scrollTrigger: { trigger: w, start: 'top 90%' },
          });
        });
      } else {
        // On mobile just make words visible immediately
        document.querySelectorAll<HTMLElement>('[data-word]').forEach(w => {
          w.style.opacity = '1';
          w.style.transform = 'none';
        });
      }

      // Hero parallax — skip on mobile (causes jank with fixed-height 100vh)
      if (!isMobile && heroTextRef.current) {
        gsap.to(heroTextRef.current, {
          yPercent: -40, ease: 'none',
          scrollTrigger: { trigger: heroRef.current, start: 'top top', end: 'bottom top', scrub: true },
        });
      }

      // Nav background on scroll
      ScrollTrigger.create({
        trigger: heroRef.current, start: 'bottom top',
        onEnter: () => navRef.current?.classList.add('nav-solid'),
        onLeaveBack: () => navRef.current?.classList.remove('nav-solid'),
      });

      // Showcase scroll progress → drives 3D + panel crossfade
      if (showcaseRef.current) {
        const dots = Array.from(document.querySelectorAll<HTMLElement>('[data-progress-dot]'));
        const panels = Array.from(document.querySelectorAll<HTMLElement>('[data-panel]'));
        ScrollTrigger.create({
          trigger: showcaseRef.current,
          start: 'top top',
          end: 'bottom bottom',
          scrub: isMobile ? 0.45 : true,
          onUpdate: (self) => {
            (window as any).__lattevShowcaseScroll = self.progress;
            const idx = Math.min(panels.length - 1, Math.floor(self.progress * panels.length * 0.999));
            panels.forEach((p, i) => p.classList.toggle('is-active', i === idx));
            dots.forEach((d, i) => d.classList.toggle('on', i === idx));
          },
        });
      }

      gsap.utils.toArray<HTMLElement>('[data-slide-left]').forEach((el) => {
        gsap.fromTo(el, { x: -80, opacity: 0 }, {
          x: 0, opacity: 1, duration: 1.4, ease: 'expo.out',
          scrollTrigger: { trigger: el, start: 'top 80%' },
        });
        const curtains = el.querySelectorAll<HTMLElement>('.about-curtain');
        if (curtains.length) {
          gsap.to(curtains, {
            scaleY: 0, duration: 1.3, ease: 'expo.inOut', stagger: 0.05,
            scrollTrigger: { trigger: el, start: 'top 75%' }
          });
        }
      });
      gsap.utils.toArray<HTMLElement>('[data-fade-right]').forEach((el) => {
        gsap.fromTo(el, { x: 60, opacity: 0 }, {
          x: 0, opacity: 1, duration: 1.4, ease: 'expo.out',
          scrollTrigger: { trigger: el, start: 'top 85%' },
        });
      });

      cleanup = () => {
        ScrollTrigger.getAll().forEach((t) => t.kill());
        gsap.ticker.remove(lenisTickerCb);
        lenis.destroy();
        document.body.classList.remove('gsap-ready');
      };
    })();
    return () => cleanup();
  }, []);

  // Marquee — pauses when tab is hidden or element is off-screen
  useEffect(() => {
    if (!marqueeRef.current) return;
    const el = marqueeRef.current;
    let x = 0;
    let raf = 0;
    let paused = false;

    const step = () => {
      raf = requestAnimationFrame(step);
      if (paused || document.hidden) return;
      x -= 0.5;
      const w = el.scrollWidth / 2;
      if (-x >= w) x = 0;
      el.style.transform = `translate3d(${x}px,0,0)`;
    };
    raf = requestAnimationFrame(step);

    // Pause when marquee scrolls off-screen
    const io = new IntersectionObserver(([e]) => { paused = !e.isIntersecting; });
    io.observe(el);
    // Pause when tab is hidden
    const onVisibility = () => { paused = document.hidden; };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  const marqueeText = content?.marquee_text || "RINGS · BRACELETS · CUFFS · BANGLES · PENDANTS · EARRINGS · ";

  return (
    <div style={{ background: "#E8B98A", color: "#3D3416" }}>

      {/* Mobile Menu Overlay */}
      {isMobileMenuOpen && (
        <div className="fixed inset-0 z-[200] flex flex-col p-6" style={{ background: "var(--background)", color: "var(--color-umber)" }}>
          <div className="flex justify-between items-center mb-12">
            <div className="font-display italic text-2xl" style={{ color: "var(--color-umber)" }}>Lattév Jouel</div>
            <button
              onClick={() => setIsMobileMenuOpen(false)}
              aria-label="Close menu"
              className="p-2 -mr-2"
            >
              <X size={28} strokeWidth={2} />
            </button>
          </div>
          <div className="flex flex-col gap-8 text-xl uppercase tracking-widest font-semibold" style={{ fontFamily: "'DM Sans', sans-serif" }}>
            <Link to="/shop" search={{ category: "all" }} onClick={() => setIsMobileMenuOpen(false)}>Collection</Link>
            {/* Category sub-links */}
            <div style={{ display: "flex", flexDirection: "column", gap: "0.6rem", paddingLeft: "1rem", marginTop: "-0.5rem" }}>
              {categorySlugs.map((cat) => (
                <Link
                  key={cat}
                  to="/shop"
                  search={{ category: cat }}
                  onClick={() => setIsMobileMenuOpen(false)}
                  style={{ fontSize: "0.85rem", letterSpacing: "0.12em", opacity: 0.65, fontWeight: 500 }}
                >
                  {categoryLabel(cat)}
                </Link>
              ))}
            </div>
            <button
              type="button"
              onClick={() => { setIsMobileMenuOpen(false); navigate({ to: "/search", search: { q: "" } }); }}
              style={{ background: "none", border: "none", cursor: "pointer", color: "inherit", fontFamily: "inherit", fontSize: "inherit", fontWeight: "inherit", letterSpacing: "inherit", textAlign: "left", padding: 0, display: "flex", alignItems: "center", gap: "0.5rem" }}
            >
              Search
            </button>
            <a href="#about" onClick={() => setIsMobileMenuOpen(false)}>About</a>
            <a href="#contact" onClick={() => setIsMobileMenuOpen(false)}>Contact</a>
            <Link to="/luxe" onClick={() => setIsMobileMenuOpen(false)} style={{ color: "#C9A96E", fontStyle: "italic" }}>Luxe ✦</Link>
            <Link to="/wishlist" onClick={() => setIsMobileMenuOpen(false)} style={{ display: "flex", alignItems: "center", gap: "0.6rem" }}>
              Wishlist
              {wishlistCount > 0 && (
                <span style={{ background: "var(--color-gold)", color: "white", fontSize: "0.65rem", fontWeight: 700, minWidth: 20, height: 20, borderRadius: "50%", display: "inline-flex", alignItems: "center", justifyContent: "center", padding: "0 4px" }}>{wishlistCount}</span>
              )}
            </Link>
            <Link to="/cart" onClick={() => setIsMobileMenuOpen(false)} style={{ display: "flex", alignItems: "center", gap: "0.6rem" }}>
              Cart
              {count > 0 && (
                <span style={{ background: "var(--color-gold)", color: "white", fontSize: "0.65rem", fontWeight: 700, minWidth: 20, height: 20, borderRadius: "50%", display: "inline-flex", alignItems: "center", justifyContent: "center", padding: "0 4px" }}>{count}</span>
              )}
            </Link>
            <Link to="/my-orders" onClick={() => setIsMobileMenuOpen(false)}>My Orders</Link>
          </div>
          <div className="mt-auto pb-8 uppercase text-sm tracking-widest" style={{ fontFamily: "'DM Sans', sans-serif", fontWeight: 700 }}>
            @lattevjouel
          </div>
        </div>
      )}


      {/* Nav */}
      <nav ref={navRef} style={{
        position: "fixed", top: 0, left: 0, right: 0, zIndex: 100,
        transition: "background-color 0.6s ease, border-color 0.6s ease, backdrop-filter 0.6s ease",
        background: "transparent",
      }}>
        {/* Banner sits at the very top of the fixed nav — this avoids overlap */}
        <DiscountBanner />
        <div style={{ padding: "1.4rem 2rem" }}>
          <div className="flex items-center justify-between max-w-7xl mx-auto w-full">
            {/* Mobile Menu Toggle (Top Left) */}
            <button
              className="md:hidden flex items-center p-2 -ml-2"
              onClick={() => setIsMobileMenuOpen(true)}
              aria-label="Open menu"
              style={{ color: "var(--color-onyx)", filter: "drop-shadow(0px 1px 4px rgba(255,255,255,0.4))" }}
            >
              <Menu size={24} strokeWidth={2} />
            </button>

            <div className="hidden md:flex gap-10 uppercase items-center" style={{ color: "var(--color-onyx)", fontFamily: "'DM Sans', sans-serif", fontSize: "0.75rem", letterSpacing: "0.15em", fontWeight: 700, textShadow: "0px 1px 4px rgba(255, 255, 255, 0.4)" }}>
              <div className="nav-dropdown">
                <Link to="/shop" search={{ category: "all" }} className="hover:text-[var(--color-gold)] transition-colors story-link nav-dropdown__trigger">
                  Collection <span aria-hidden="true">▾</span>
                </Link>
                <div className="nav-dropdown__menu" role="menu">
                  <Link to="/shop" search={{ category: "all" }} className="nav-dropdown__item">All Pieces</Link>
                  {categorySlugs.map((cat) => (
                    <Link key={cat} to="/shop" search={{ category: cat }} className="nav-dropdown__item">
                      {categoryLabel(cat)}
                    </Link>
                  ))}
                </div>
              </div>
              <a href="#about" className="hover:text-[var(--color-gold)] transition-colors story-link">About</a>
              <a href="#contact" className="hover:text-[var(--color-gold)] transition-colors story-link">Contact</a>
              <Link to="/my-orders" className="hover:text-[var(--color-gold)] transition-colors story-link">My Orders</Link>
              <Link to="/luxe" className="story-link" style={{ color: "var(--color-gold)", fontStyle: "italic", letterSpacing: "0.12em" }}>Luxe ✦</Link>
            </div>


            <div className="flex items-center gap-5 ml-auto md:ml-0" style={{ color: "var(--color-onyx)", filter: "drop-shadow(0px 1px 4px rgba(255,255,255,0.4))" }}>
              {/* Search icon */}
              <button
                type="button"
                className="cart-nav-link hidden md:flex"
                aria-label="Search"
                onClick={() => navigate({ to: "/search", search: { q: "" } })}
                style={{ background: "none", border: "none", cursor: "pointer", padding: 0, color: "inherit" }}
              >
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" style={{ display: "block" }}>
                  <circle cx="11" cy="11" r="8" /><path d="m21 21-4.35-4.35" />
                </svg>
              </button>
              {/* Wishlist icon */}
              <Link to="/wishlist" className="cart-nav-link" aria-label={`Wishlist (${wishlistCount})`}>
                <Heart size={17} strokeWidth={1.5} fill={wishlistCount > 0 ? "var(--color-gold)" : "none"} stroke="currentColor" style={{ display: "block" }} />
                {wishlistCount > 0 && <span className="cart-badge">{wishlistCount}</span>}
              </Link>
              {/* Cart bag icon */}
              <Link to="/cart" className="cart-nav-link" aria-label={`Cart (${count} items)`}>
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" style={{ display: "block" }}>
                  <path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z" />
                  <line x1="3" y1="6" x2="21" y2="6" />
                  <path d="M16 10a4 4 0 0 1-8 0" />
                </svg>
                {count > 0 && <span className="cart-badge">{count}</span>}
              </Link>
              <div className="hidden md:block uppercase" style={{ color: "var(--color-onyx)", fontFamily: "'DM Sans', sans-serif", fontSize: "0.75rem", letterSpacing: "0.15em", fontWeight: 700, textShadow: "0px 1px 4px rgba(255, 255, 255, 0.4)" }}>
                @lattevjouel
              </div>
            </div>
          </div>
        </div>
      </nav>

      {/* Hero */}
      <section ref={heroRef} style={{ position: "relative", height: "100vh", minHeight: 600, overflow: "hidden", background: "var(--background)" }}>
        <video
          ref={(el) => {
            heroVideoRef.current = el;
            if (el) {
              el.muted = true;
              el.defaultMuted = true;
              el.playsInline = true;
              el.setAttribute('playsinline', '');
              el.setAttribute('webkit-playsinline', '');
            }
          }}
          src={content?.hero_video_url || heroVideoAsset.url}
          autoPlay
          muted
          loop
          playsInline
          // @ts-ignore
          webkit-playsinline="true"
          preload="auto"
          disablePictureInPicture
          // @ts-ignore
          x-webkit-airplay="deny"
          // @ts-ignore
          disableRemotePlayback
          style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", zIndex: 0 }}
        />
        {/* Subtle gradient overlay so text reads clearly */}
        <div style={{ position: "absolute", inset: 0, background: "linear-gradient(180deg, rgba(20,15,8,0.15) 0%, rgba(20,15,8,0.05) 50%, rgba(20,15,8,0.75) 100%)", pointerEvents: "none", zIndex: 1 }} />

        {/* 3D logo — top 65% */}
        <div className="hero-mega-logo">
          <LogoHero3D className="w-full h-full" />
        </div>

        {/* CTA block — absolutely pinned below 3D logo */}
        <div
          ref={heroTextRef}
          style={{
            position: "absolute",
            bottom: "8%",
            left: 0,
            right: 0,
            zIndex: 2,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            textAlign: "center",
            padding: "0 1.5rem",
            pointerEvents: "none",
          }}
        >
          <h1 className="sr-only">Lattév Jouel — Fine Contemporary Jewellery</h1>
          <Link to="/shop" search={{ category: "all" }} className="liquid-glass-btn font-bold" style={{ pointerEvents: "auto" }}>
            Explore Collection
          </Link>
        </div>

        <div style={{ position: "absolute", bottom: "1.5rem", left: "50%", transform: "translateX(-50%)", color: "var(--color-gold)", fontSize: "0.65rem", letterSpacing: "0.25em", textTransform: "uppercase", opacity: 0.75, animation: "scrollHint 2.4s ease-in-out infinite", zIndex: 3 }}>
          Scroll ↓
        </div>
      </section>

      {/* Marquee */}
      <section style={{ background: "#E8B98A", borderTop: "1px solid rgba(107,115,38,0.2)", borderBottom: "1px solid rgba(107,115,38,0.2)", overflow: "hidden", padding: "1.8rem 0" }}>
        <div ref={marqueeRef} style={{ whiteSpace: "nowrap", willChange: "transform" }}>
          {[0, 1, 2, 3].map((i) => (
            <span key={i} className="font-display tracking-wider-luxe uppercase" style={{ color: "var(--color-gold)", fontSize: "1.4rem", paddingRight: "2rem" }}>
              {marqueeText}
            </span>
          ))}
        </div>
      </section>
      {/* 3D Showcase — pinned, scroll-interactive */}
      <section
        ref={showcaseRef}
        style={{ position: "relative", height: "200vh", background: "#E8B98A", borderBottom: "1px solid rgba(107,115,38,0.2)" }}
      >
        <div style={{ position: "sticky", top: 0, height: "100vh", overflow: "hidden", willChange: "transform" }}>
          <Scene3D variant="showcase" active={isAppReady} />
          {/* vignette to keep text readable */}
          <div style={{ position: "absolute", inset: 0, background: "radial-gradient(ellipse at center, transparent 35%, rgba(240,213,180,0.85) 90%)", pointerEvents: "none" }} />

          <div className="showcase-progress">
            {[0, 1, 2].map((i) => (
              <span key={i} data-progress-dot={i} />
            ))}
          </div>

          {/* Mobile skip button — visible only on small screens */}
          <button
            className="md:hidden"
            onClick={() => showcaseRef.current?.scrollIntoView({ block: "end", behavior: "smooth" })}
            style={{
              position: "absolute",
              bottom: "2rem",
              left: "50%",
              transform: "translateX(-50%)",
              zIndex: 6,
              background: "rgba(232,185,138,0.7)",
              backdropFilter: "blur(10px)",
              border: "1px solid rgba(107,115,38,0.35)",
              borderRadius: "999px",
              color: "var(--color-gold)",
              fontFamily: "'DM Sans', sans-serif",
              fontSize: "0.6rem",
              letterSpacing: "0.25em",
              textTransform: "uppercase",
              padding: "0.6rem 1.4rem",
              cursor: "pointer",
            }}
          >
            Skip ↓
          </button>

          <div className="showcase-panel" data-panel={0}>
            <h2
              className="font-display"
              style={{
                fontWeight: 300,
                color: "var(--color-umber)",
                fontSize: "clamp(3.2rem, 10vw, 7rem)",
                lineHeight: 1.05,
                letterSpacing: "0.03em",
              }}
            >
              Lattév
            </h2>
          </div>

          <div className="showcase-panel" data-panel={1}>
            <h2
              className="font-display"
              style={{
                fontWeight: 300,
                color: "var(--color-umber)",
                fontSize: "clamp(2.6rem, 7vw, 5.5rem)",
                lineHeight: 1.1,
                letterSpacing: "0.02em",
              }}
            >
              The Art of Adorning
            </h2>
          </div>

          <div className="showcase-panel" data-panel={2}>
            <h2
              className="font-display"
              style={{
                fontWeight: 300,
                color: "var(--color-umber)",
                fontSize: "clamp(2.6rem, 7vw, 5.5rem)",
                lineHeight: 1.1,
                letterSpacing: "0.02em",
              }}
            >
              Adorn your everyday
            </h2>
            <Link to="/shop" search={{ category: "all" }} className="liquid-glass-btn mt-8" style={{ pointerEvents: "auto" }}>Enter the Boutique</Link>
          </div>

        </div>
      </section>

      {/* Also Featured On */}
      <AlsoFeaturedSection content={safeContent} />

      {/* Featured Pieces Slider */}
      <FeaturedPiecesSection content={safeContent} />

      {/* ── Luxury Section ── */}
      <LuxurySection content={safeContent} />

      {/* ── A Note From the Founder ── */}
      <section className="founder-letter-section">
        <div className="founder-letter-inner">
          {/* Eyebrow */}
          <div className="uppercase tracking-luxe font-semibold founder-letter-eyebrow">
            A Note From the Founder
          </div>

          {/* Pull quote */}
          <blockquote className="founder-letter-quote">
            "The right piece can completely change how you feel. It isn't about wearing more—it's about wearing something that feels like you."
          </blockquote>

          {/* Editorial Layout: Portrait + Letter */}
          <div className="founder-letter-layout">
            <aside className="founder-letter-media">
              <div className="founder-portrait-card">
                <div className="founder-portrait-frame">
                  <picture>
                    <source srcSet="/lavanya-founder.webp" type="image/webp" />
                    <img
                      src={content?.founder_image_url || "/lavanya-founder.jpg"}
                      alt="Lavanya Pahwa — Founder & Creative Director, Lattév Jouel"
                      className="founder-portrait-img"
                      loading="lazy"
                    />
                  </picture>
                  <div className="founder-portrait-accent-border" aria-hidden="true" />
                </div>
                <div className="founder-portrait-caption">
                  <div className="founder-portrait-name">Lavanya Pahwa</div>
                  <div className="founder-portrait-role">Founder, Lattév Jouel</div>
                  <div className="founder-portrait-origin">Mumbai, India</div>
                </div>
              </div>
            </aside>

            <div className="founder-letter-main">
              <div className="founder-letter-body">
                <p>Hi, I'm Lavanya, the founder of Lattév.</p>
                <p>
                  Lattév started with something very simple—I just really, really loved jewellery. I was the person who collected earrings, rings and necklaces like they were souvenirs. My collection kept growing because I loved finding pieces that felt different, and somehow, my friends always ended up borrowing my jewellery or asking me what would look good with a particular outfit.
                </p>
                <p>
                  During the lockdown, when I was just 16, I wondered whether people would actually pay for my taste in jewellery. So I bought just ten pieces as an experiment. The rest is history.
                </p>
                <p>
                  Like many small businesses, Lattév had to pause a few times while I focused on college. But every break only made me more certain that this is what I wanted to build. 2026 is the year Lattév is back—and this time, it's here to stay.
                </p>
                <p>
                  People often ask why I chose jewellery. The truth is, I never really chose it. Jewellery chose me.
                </p>
                <p>
                  I've always believed that the right piece can completely change how you feel. It isn't about wearing more—it's about wearing something that feels like you.
                </p>
                <p>
                  When I started sourcing, I realised the market had two problems: everything looked the same, and styling advice had disappeared. Everyone was selling jewellery, but very few were helping people discover what actually suited their face, skin tone, personality or wardrobe. That's what I wanted Lattév to be—not just another jewellery store, but a place where someone could ask, <em>"What would look good on me?"</em> and get an honest answer.
                </p>
                <p>
                  Quality has always come before everything else. No matter how beautiful a design is, if the quality doesn't meet my standards, it doesn't become part of Lattév.
                </p>
                <p>
                  People often think Lattév is a French word. It's actually much more personal than that. The name comes from the initials of me and my sisters—<strong>L</strong>avanya, <strong>T</strong>ia and <strong>V</strong>edanshi. A little piece of my family has been part of this brand from day one.
                </p>
                <p>
                  The moments that make me proud aren't sales numbers. They're the customers who come back to our next pop-up wearing jewellery they bought from us months ago. Those conversations are my favourite part of this journey.
                </p>
              </div>

              {/* Closing line */}
              <p className="founder-letter-closing">
                At its heart, Lattév is about experimenting, embracing and owning who you are. My hope is that when you open a Lattév box, you don't just see jewellery—you see a little extension of yourself. Something that feels like it already belonged to you before you even wore it.
              </p>
              <p className="founder-letter-thanks">Thank you for being here. I'm so glad you found us.</p>

              {/* Signature */}
              <div className="founder-letter-sig">
                <span className="founder-letter-sig-name">— Lavanya</span>
                <span className="founder-letter-sig-title">Founder, Lattév Jouel</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* About */}

      <section id="about" style={{ background: "var(--background)", color: "var(--foreground)" }}>
        <div className="grid md:grid-cols-2 gap-0 items-stretch min-h-screen">
          <div data-slide-left className="overflow-hidden relative" style={{ minHeight: "60vh" }}>
            <img src={content?.about_image_url || boothAsset.url} alt="Lattév Jouel pop-up boutique with curated jewellery displays" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
            <span className="about-curtain about-curtain--top" />
            <span className="about-curtain about-curtain--bottom" />
          </div>
          <div data-fade-right className="flex items-center justify-center p-10 md:p-20">
            <div>
              <h2 className="font-display mt-6" style={{ fontWeight: 300, fontSize: "clamp(2rem, 4vw, 3.5rem)", lineHeight: 1.15 }}>
                {content?.about_title_1 || "Jewellery is not decoration."}
                <br />
                <span style={{ color: "var(--color-gold-soft)" }}>{content?.about_title_2 || "It is identity."}</span>
              </h2>
              <p className="mt-4 uppercase tracking-luxe" style={{ color: "var(--color-gold-soft)", opacity: 0.8, fontFamily: "'DM Sans', sans-serif", fontSize: "0.72rem" }}>
                {content?.about_tagline || "— Founded in Mumbai"}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Community — Live Instagram Reels (official embed) */}
      <section id="community" className="community-section">
        <div className="community-inner">
          <div style={{ textAlign: "center", marginBottom: "3rem" }}>
            <div className="uppercase tracking-luxe font-semibold" style={{ color: "var(--color-gold)", opacity: 0.8, fontSize: "0.75rem", marginBottom: "0.5rem" }}>Follow Along</div>
            <h2 style={{ fontFamily: "'Cormorant Garamond', serif", fontWeight: 400, fontStyle: "normal", fontSize: "clamp(2rem, 4vw, 3rem)", marginTop: "0.5rem", color: "var(--color-umber)", letterSpacing: "0.03em" }}>As Seen on Instagram</h2>
            <p style={{ fontFamily: "'DM Sans', sans-serif", fontSize: "0.78rem", color: "var(--color-umber)", opacity: 0.5, marginTop: "0.75rem" }}>Live reels · Updated automatically</p>
          </div>
          <InstagramReels />
        </div>
      </section>

      {/* Reviews — customer screenshots, editable from admin app */}
      {reviews.length > 0 && (
        <section style={{ background: "var(--background)", padding: "6rem 0", overflow: "hidden" }}>
          <div style={{ textAlign: "center", marginBottom: "3rem", padding: "0 1.5rem" }}>
            <div className="uppercase tracking-luxe font-semibold" style={{ color: "var(--color-gold)", opacity: 0.8, fontSize: "0.75rem", marginBottom: "0.5rem" }}>Real Love</div>
            <h2 style={{ fontFamily: "'Cormorant Garamond', serif", fontWeight: 400, fontSize: "clamp(2rem, 4vw, 3rem)", color: "var(--color-umber)", letterSpacing: "0.03em" }}>
              {content?.reviews_heading || "What they're saying"}
            </h2>
          </div>
          {/* Grid: 2 cols on mobile, 4 on desktop */}
          <div style={{ padding: "0 1rem" }}>
            <div className="reviews-grid">
              {reviews.map((review) => (
                <div key={review.id}>
                  <div style={{ background: "rgba(255,248,228,0.4)", backdropFilter: "blur(12px)", border: "1px solid rgba(107,115,38,0.18)", borderRadius: 16, overflow: "hidden" }}>
                    <img
                      src={review.screenshot_url}
                      alt={`Review by ${review.customer_name}`}
                      loading="lazy"
                      style={{ width: "100%", display: "block", objectFit: "cover" }}
                    />
                    <div style={{ padding: "0.65rem 0.85rem", fontFamily: "'DM Sans', sans-serif", fontSize: "0.72rem", color: "var(--color-umber)", opacity: 0.7, letterSpacing: "0.04em" }}>
                      — {review.customer_name}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
          {/* Share your experience CTA */}
          <div style={{ textAlign: "center", marginTop: "3rem" }}>
            <a
              href={WHATSAPP_URL.review}
              target="_blank"
              rel="noopener noreferrer"
              className="liquid-glass-btn"
              style={{ display: "inline-flex", alignItems: "center", gap: "0.5rem" }}
            >
              Share Your Experience
            </a>
          </div>
        </section>
      )}

      {/* Footer */}
      <footer id="contact" style={{ background: "#E8B98A", color: "var(--color-umber)", padding: "5rem 1.5rem 2rem", borderTop: "1px solid rgba(107,115,38,0.2)" }}>
        <div className="max-w-7xl mx-auto grid md:grid-cols-3 gap-12">
          <div>
            <img src={logoAsset.url} alt="Lattév Jouel" style={{ height: 96, width: "auto", display: "block" }} />
            <p className="mt-4 text-sm opacity-70 max-w-xs leading-relaxed">Fine contemporary jewellery. Curated in India for the bold and the becoming.</p>
          </div>
          <div>
            <div className="uppercase tracking-luxe font-semibold" style={{ color: "var(--color-gold)", fontSize: "0.75rem", marginBottom: "1.25rem" }}>Navigate</div>
            <ul className="space-y-3 text-sm">
              <li><Link to="/shop" search={{ category: "all" }} className="hover:text-[var(--color-gold)] transition-colors">Collection</Link></li>
              <li><a href="#about" className="hover:text-[var(--color-gold)] transition-colors">About</a></li>
              <li><a href="#contact" className="hover:text-[var(--color-gold)] transition-colors">Contact</a></li>
              <li><Link to="/wishlist" className="hover:text-[var(--color-gold)] transition-colors">Wishlist</Link></li>
              <li><Link to="/my-orders" className="hover:text-[var(--color-gold)] transition-colors">My Orders</Link></li>
              <li><Link to="/search" search={{ q: "" }} className="hover:text-[var(--color-gold)] transition-colors">Search</Link></li>
            </ul>
          </div>
          <div>
            <div className="uppercase tracking-luxe font-semibold" style={{ color: "var(--color-gold)", fontSize: "0.75rem", marginBottom: "1.25rem" }}>Contact</div>
            <p className="font-display text-2xl" style={{ color: "var(--color-umber)" }}>Lavanya Pahwa</p>
            <ul className="mt-4 space-y-2 text-sm opacity-80">
              <li>
                <a href="https://instagram.com/lattevjouel" target="_blank" rel="noopener noreferrer" className="hover:text-[var(--color-gold)] transition-colors">
                  Instagram · <em className="font-display italic">@lattevjouel</em>
                </a>
              </li>
              <li>
                <a href="mailto:lavanyapahwa717@gmail.com" className="hover:text-[var(--color-gold)] transition-colors break-all">lavanyapahwa717@gmail.com</a>
              </li>
            </ul>
            <p className="mt-5 text-base" style={{ color: "var(--color-gold)", fontFamily: "'Cormorant Garamond', serif", fontWeight: 400, fontStyle: "normal", letterSpacing: "0.05em" }}>Love, Lattév.</p>
          </div>
        </div>
        {/* Policy links */}
        <div className="max-w-7xl mx-auto mt-10" style={{ display: "flex", justifyContent: "center", gap: "1.5rem", flexWrap: "wrap", fontFamily: "'DM Sans', sans-serif", fontSize: "0.68rem", letterSpacing: "0.12em", textTransform: "uppercase", opacity: 0.5 }}>
          <Link to="/policies/shipping" style={{ color: "var(--color-umber)", textDecoration: "none" }}>Shipping Policy</Link>
          <Link to="/policies/returns" style={{ color: "var(--color-umber)", textDecoration: "none" }}>Returns</Link>
          <Link to="/policies/terms" style={{ color: "var(--color-umber)", textDecoration: "none" }}>Terms & FAQs</Link>
        </div>
        <div className="max-w-7xl mx-auto mt-8 pt-6 border-t border-[rgba(107,115,38,0.15)] text-center text-[0.65rem] tracking-wider-luxe uppercase opacity-60">
          © {new Date().getFullYear()} Lattév Jouel. All pieces curated in India.
        </div>
      </footer>
    </div>
  );
}
