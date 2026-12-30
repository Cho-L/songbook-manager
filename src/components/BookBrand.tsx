import { isStageBackdrop, type BookBackdrop } from "../types/bookDesign";
import { coverImage } from "../utils/signatureLooks";
import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight, ChevronUp, ChevronDown, ImagePlus, X } from "lucide-react";
import type { Song } from "../types/song";
import { channels, channelUrl, featuredSongs, movePick, preparePhoto, type BookBrand, type Photo } from "../utils/bookBrand";
import "./BookBrand.css";

export function ChannelLinks({ brand }: { brand: BookBrand }) {
  const links = channels.flatMap(({ key, label }) => {
    const url = channelUrl(key, brand.links[key] ?? "");
    return url ? [<a key={key} href={url} target="_blank" rel="noopener noreferrer" title={url}>
      {label}<ArrowUpRight size={14} aria-hidden />
    </a>] : [];
  });
  return links.length ? <nav className="brand-links" aria-label="공개 채널">{links}</nav> : null;
}

export function FeaturedSongs({ songs, brand, backdrop, destination }: {
  songs: Song[]; brand: BookBrand; backdrop: BookBackdrop; destination?: (song: Song) => string;
}) {
  const picks = featuredSongs(songs, brand.picks);
  if (!picks.length) return null;
  const art = coverImage(brand.banner, isStageBackdrop(backdrop) ? backdrop : undefined);
  return <div className="brand-feature">
    <h2>대표곡 <span aria-hidden="true">ARTIST PICKS</span></h2>
    <div className="brand-tracks">
      {picks.map((song, index) => {
        const content = <>
          <span className="pick-album" aria-hidden>
            <span className="pick-disc"/>
            <span className="pick-jacket">{art && <img src={art} alt=""/>}<b>0{index+1}</b></span>
          </span>
          <span><strong>{song.title}</strong><small>{song.artist}</small></span>
          <ArrowUpRight size={17} aria-hidden />
        </>;
        return destination
          ? <Link key={song.id} to={destination(song)}>{content}</Link>
          : <div key={song.id}>{content}</div>;
      })}
    </div>
  </div>;
}

export function BrandEditor({ brand, songs, change, busy, onBusy }: {
  brand: BookBrand; songs: Song[]; change: (brand: BookBrand) => void;
  busy: boolean; onBusy: (value: boolean) => void;
}) {
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const selected = featuredSongs(songs, brand.picks);
  const matching = songs.filter(s => !brand.picks.includes(s.id)
    && (s.title + " " + s.artist).toLowerCase().includes(query.trim().toLowerCase())).slice(0, 6);

  async function upload(key: Photo, file: File) {
    onBusy(true);
    setError("");
    try {
      change({ ...brand, [key]: await preparePhoto(file, key) });
    } catch (e) {
      setError(e instanceof Error && !(e instanceof DOMException) ? e.message : "이미지를 읽을 수 없어요. 다른 파일을 선택하세요.");
    } finally {
      onBusy(false);
    }
  }

  return <section className="brand-editor">
    <h2>방송인 프로필</h2>
    <p className="studio-note">저장하면 누구나 볼 수 있어요. 비워 둔 항목은 표시하지 않아요.</p>
    <div className="brand-images">
      {(["avatar", "banner"] as const).map(key => {
        const label = key === "avatar" ? "프로필 사진" : "배너";
        return <div key={key}>
          <label className="brand-picker">
            {brand[key] ? <img src={brand[key]} alt="" /> : <ImagePlus size={24} aria-hidden />}
            {label} {brand[key] ? "변경" : "선택"}
            <input type="file" accept="image/jpeg,image/png,image/webp" onChange={e => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) void upload(key, file);
            }}/>
          </label>
          {brand[key] && <button onClick={() => change({ ...brand, [key]: undefined })}>{label} 삭제</button>}
        </div>;
      })}
    </div>
    <p className="studio-note">JPG, PNG, WebP · 5MB 이하. 사진은 정사각형, 배너는 가로 3:1로 가운데를 잘라요. 배너를 지우면 테마가 다시 보여요.</p>
    {busy && <p role="status">이미지 준비 중…</p>}
    {error && <p role="alert">{error}</p>}
    <details>
      <summary>공개 채널 링크</summary>
      <p className="studio-note">채널이나 카페의 HTTPS 홈 주소를 넣어 주세요. 공유용 추가 매개변수는 저장하지 않아요.</p>
      {channels.map(({key,label,example}) => {
        const value = brand.links[key] ?? "";
        const invalid = !!value && !channelUrl(key, value);
        return <label key={key}>{label}
          <input type="text" inputMode="url" autoComplete="off" placeholder={example} value={value} maxLength={512}
            aria-invalid={invalid} onChange={e => change({ ...brand, links: { ...brand.links, [key]: e.target.value } })}/>
          {invalid && <span role="alert">{label} 홈 주소를 확인해 주세요.</span>}
        </label>;
      })}
    </details>
    <details>
      <summary>대표곡 선택 · {selected.length}/3</summary>
      <p className="studio-note">위아래 화살표로 노래책과 홍보 카드에 표시할 순서를 정하세요.</p>
      {selected.map((s,i) => <div className="brand-order" key={s.id}>
        <span className="brand-record" aria-hidden>0{i+1}</span>
        <span><strong>{s.title}</strong><small>{s.artist}</small></span>
        {([-1,1] as const).map(offset => {
          const Icon = offset === -1 ? ChevronUp : ChevronDown;
          return <button type="button" key={offset} disabled={!selected[i + offset]}
            aria-label={`${s.title} ${offset === -1 ? "위로" : "아래로"}`}
            onClick={() => change({ ...brand, picks: movePick(selected.map(item => item.id), i, offset) })}>
            <Icon size={18} aria-hidden/>
          </button>;
        })}
        <button type="button" aria-label={s.title + " 대표곡에서 제거"} onClick={() => change({ ...brand, picks: selected.filter(item => item.id !== s.id).map(item => item.id) })}>
          <X size={16} aria-hidden/>
        </button>
      </div>)}
      {!songs.length ? <p className="studio-note">곡을 등록하면 대표곡을 고를 수 있어요.</p> : selected.length < 3 && <>
        <input type="text" aria-label="대표곡 검색" placeholder="곡 제목이나 가수 검색" value={query} onChange={e => setQuery(e.target.value)}/>
        {matching.map(s => <button className="brand-choice" key={s.id} onClick={() => {
          change({ ...brand, picks: [...selected.map(item => item.id), s.id] });
          setQuery("");
        }}><span>{s.title} · {s.artist}</span>＋</button>)}
        {!matching.length && <p className="studio-note">추가할 곡이 없어요.</p>}
      </>}
    </details>
  </section>;
}
