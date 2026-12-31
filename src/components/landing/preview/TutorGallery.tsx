import { useId } from "react";
import { ArrowUpRight } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Blobatar } from "@blobatar/react";
import { Identity } from "@/live/Identity";
import { galleryCopy, galleryLocale } from "@/live/galleryCopy";
import { getTutorIdentity, primaryTutorIds, type PrimaryTutorId } from "@/live/profiles";
import "./preview.css";

interface TutorGalleryProps {
    tutorId: PrimaryTutorId;
    onSelect: (id: PrimaryTutorId) => void;
}

const portraits = primaryTutorIds.map((id) => ({
    id,
    portrait: getTutorIdentity(id, undefined, true),
}));

export function TutorGallery({ tutorId, onSelect }: TutorGalleryProps) {
    const { t, i18n } = useTranslation("landingPreview");
    const group = useId();
    const copy = galleryCopy[galleryLocale(i18n.language)];
    const [name, traits, style] = copy.tutors[tutorId];

    return (
        <section id="tutors" aria-labelledby="gallery-title" className="landing-block lp-gallery">
            <h2 className="landing-title" id="gallery-title">
                {t("gallery")}
            </h2>
            <div className="lp-picker">
                <div role="radiogroup" aria-label={copy.group} className="flex items-start">
                    {portraits.map(({ id, portrait }) => (
                        <label className="lp-tutor" key={id}>
                            <input
                                className="sr-only"
                                type="radio"
                                name={group}
                                value={id}
                                checked={id === tutorId}
                                onChange={() => onSelect(id)}
                                onKeyDown={(event) => {
                                    if (event.key === "Enter") {
                                        event.preventDefault();
                                        event.currentTarget.click();
                                    }
                                }}
                            />
                            <span className="lp-portrait" aria-hidden>
                                {id === tutorId ? (
                                    <Identity scripted id={id} state="waiting" />
                                ) : (
                                    portrait && (
                                        <Blobatar
                                            name={portrait.name}
                                            traits={portrait.avatarTraits}
                                            palette={portrait.colors}
                                            background={false}
                                        />
                                    )
                                )}
                            </span>
                            <span className="lp-name">{copy.tutors[id][0]}</span>
                        </label>
                    ))}
                </div>
                <div className="lp-selection">
                    <div aria-live="polite" aria-atomic="true" className="lp-bio">
                        <h3 className="text-2xl font-semibold tracking-tight sm:text-3xl">
                            {name}
                        </h3>
                        <p className="mt-1 text-sm text-[#b4b4bb]">{traits}</p>
                        <p className="mt-4 text-pretty leading-relaxed md:text-lg">{style}</p>
                    </div>
                    <a className="lp-tool mt-2" href="#lesson">
                        {t("try")} <ArrowUpRight size={17} aria-hidden />
                    </a>
                </div>
            </div>
        </section>
    );
}
