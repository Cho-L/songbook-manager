export function PreviewContrastNotice({ labels }: { labels: string[] }) {
  return (
    <div aria-live="polite">
      {labels.length > 0 && (
        <p className="my-2 rounded-lg border border-amber-300/40 bg-[#352814] px-3 py-2 text-[13px] leading-relaxed text-[#fff0ca]" data-testid="preview-contrast-notice">
          {labels.join("·")} 색이 배경과 비슷해서 읽기 어려울 수 있어요. 더 밝거나 어두운 글자색을 골라보세요.
        </p>
      )}
    </div>
  );
}
