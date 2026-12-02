import { getYouTubeVideoId } from './youtube.js';

const YOUTUBE_USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

type SubtitleInfo = {
    title: string;
    channelName: string | null;
    hasEnglishSubtitles: boolean;
};

export async function fetchSubtitleInfo(link: string): Promise<SubtitleInfo> {
    const videoId = getYouTubeVideoId(link);
    if (!videoId) throw new Error('Missing YouTube video ID');

    const response = await fetch(`https://www.youtube.com/watch?v=${videoId}&hl=en`, {
        headers: { 'User-Agent': YOUTUBE_USER_AGENT },
        signal: AbortSignal.timeout(10_000),
    });

    if (!response.ok) throw new Error('Could not load the YouTube video');

    const html = await response.text();
    const marker = 'ytInitialPlayerResponse = ';
    const markerIndex = html.indexOf(marker);
    if (markerIndex === -1) throw new Error('YouTube video data was not found');

    // Read the embedded player data from the YouTube page.
    const jsonStart = markerIndex + marker.length;
    const jsonEnd = html.indexOf('};', jsonStart);
    if (jsonEnd === -1) throw new Error('YouTube player data was incomplete');

    const player = JSON.parse(html.slice(jsonStart, jsonEnd + 1));
    const tracks = player.captions?.playerCaptionsTracklistRenderer?.captionTracks ?? [];

    return {
        title: player.videoDetails?.title ?? '',
        channelName: player.videoDetails?.author ?? null,
        hasEnglishSubtitles: tracks.some((track: { languageCode?: string; vssId?: string }) =>
            track.languageCode?.startsWith('en')
            && track.vssId
            && !track.vssId.startsWith('a.'),
        ),
    };
}