# Разведка Blobatar

## Пакет

- `blobatar` 2.7.0 + `@blobatar/react` 2.7.0 (`package.json`, `package-lock.json`).

## Рендер

- `animate=false` — `<img>` с data URI.
- `animate="always" | "hover"` — inline SVG, примерно 12 DOM-узлов на аватарку (`node_modules/blobatar/src/react.tsx:45-50`).

## Публичный API / пропсы

Обязательный: `name` (seed). Опциональные: `size`, `background`, `palette`, `hue`, `tone`, `normalize`, `contrast`, `title`, `animate`, `expression`, `traits`. Остальные — `ImgHTMLAttributes` или `SVGProps` (`node_modules/blobatar/src/react.tsx:52-66`).

## Доступ к частям

- Через `traits` (`shape`, `hue`, `tone`, `eye.{gap,rx,lean}`, `body.{r,n,ratio}`) и `expression`.
- Прямого доступа к DOM-элементам глаз/тела через `ref` или API нет: они генерируются внутри компонента.
- Gaze управляется через CSS custom properties `--mo-track-x` / `--mo-track-y` (`node_modules/blobatar/dist/gaze.d.ts:34-37`). Драйвер gaze — отдельный entry point `@blobatar/react`.

## Каталог репетиторов

- 10 записей: `src/api/mocks/blobatars.ts` (miya, oscar, luna, max, alex, zoe, nova, kai, lira, orion).

## Безопасность CSS-трансформ контейнера

- `motion.css` резервирует `transform` для `.mo-eyes` и `.mo-body` — внутренние слои используют собственные трансформы.
- Внешний контейнер над `<Blobatar>` может применять `scale`, `translate`, `opacity` без конфликта, если не перезаписывает внутренние классы `.mo-root`/`.mo-eyes`.

## Стратегия анимации

- Только трансформы/opacity внешнего контейнера (scale дыхания, squash при речи, смещение gaze).
- Управление взглядом — через CSS custom properties (gaze driver) или через prop `expression`.
- Прямые DOM-манипуляции внутри SVG рискованы: React пересоздаёт SVG при смене `animate` или `traits`.
