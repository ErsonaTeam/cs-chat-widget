(function () {
  "use strict";

  // Prevent multiple initializations
  if (window.ChatWidgetInitialized) {
    return;
  }
  window.ChatWidgetInitialized = true;

  // === MESSAGING INTEGRATION BLOCK START ===
  // Find the widget script tag.
  // Preferred: <script id="ersona-chat-widget" data-widget-id="...">
  // Fallback: any <script> with data-widget-id (or legacy data-company-id) on it.
  const widgetScript = document.getElementById('ersona-chat-widget')
                       || document.querySelector('script[data-widget-id]')
                       || document.querySelector('script[data-company-id]');
  const ds = (widgetScript && widgetScript.dataset) || {};

  // Accept data-widget-id (preferred) or legacy data-company-id (same value either way).
  const widgetId = ds.widgetId || ds.companyId || 'default';
  const widgetLanguage = ds.language || null;

  // Session management - always start fresh
  const clearSessionOnLoad = () => {
    // Always clear session storage on page load to ensure fresh sessions
    sessionStorage.removeItem('chatWidget_conversationId');
    conversationId = null;
    stopPolling();
  };

  // Generate UUID for conversationId
  const generateUUID = () => {
    return 'xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) {
      const r = Math.random() * 16 | 0;
      const v = c === 'x' ? r : (r & 0x3 | 0x8);
      return v.toString(16);
    });
  };

  // Polling state
  let pollingInterval = null;
  let conversationId = null;
  let inactivityTimer = null;
  const POLLING_INTERVAL_MS = 2500; // 2.5 seconds

  // Stop polling
  const stopPolling = () => {
    if (pollingInterval) {
      clearInterval(pollingInterval);
      pollingInterval = null;
    }
  };

  // Inactivity cleanup (1 hour)
  const INACTIVITY_TIMEOUT = 60 * 60 * 1000;

  // Reset inactivity timer
  const resetInactivityTimer = () => {
    if (inactivityTimer) {
      clearTimeout(inactivityTimer);
    }
    
    inactivityTimer = setTimeout(() => {
      console.log('Chat Widget - Stopping polling due to inactivity');
      stopPolling();
    }, INACTIVITY_TIMEOUT);
  };

  // Track user activity
  const trackActivity = () => {
    resetInactivityTimer();
  };

  // Floating button color — neutral by design.
  // The widget itself themes from MongoDB once opened; the host-page button stays neutral
  // to avoid an extra HTTP request on every page load just to color a 60px circle.
  const buttonColors = { primary: '#1A3A5C', primaryLight: '#244E75' };

  // Message type constants
  const MESSAGE_TYPES = {
    AGENT_MESSAGE: 'CHAT_WIDGET_AGENT_MESSAGE',
    SEND_MESSAGE: 'CHAT_WIDGET_SEND_MESSAGE',
    RESIZE_WIDGET: 'CHAT_WIDGET_RESIZE',
    RESET_CHAT: 'CHAT_WIDGET_RESET_CHAT',
    LAUNCHER: 'CHAT_WIDGET_LAUNCHER'
  };

  const widgetServiceBaseUrl = "__WIDGET_SERVICE_URL__" !== "__WIDGET_" + "SERVICE_URL__"
      ? "__WIDGET_SERVICE_URL__"
      : "http://localhost:3000";

  // Clear session on every load to ensure fresh sessions
  clearSessionOnLoad();

  // Start polling for messages
  const startPolling = () => {
    if (pollingInterval) return; // Already polling

    pollingInterval = setInterval(async () => {
      if (!conversationId) return;
      const polledId = conversationId;

      try {
        const response = await fetch(
          `${widgetServiceBaseUrl}/api/widget/poll?conversationId=${polledId}`
        );

        if (!response.ok) return;

        const result = await response.json();
        // The guest reset the chat meanwhile: this answer belongs to the old one
        if (conversationId !== polledId) return;

        if (result.success && result.data) {
          // Forward to iframe
          if (iframe && iframe.contentWindow) {
            iframe.contentWindow.postMessage({
              type: MESSAGE_TYPES.AGENT_MESSAGE,
              message: result.data.message,
              timestamp: result.data.timestamp,
              hotelOptions: result.data.hotelOptions,
              roomSearchResults: result.data.roomSearchResults,
              listingOptions: result.data.listingOptions,
              formId: result.data.formId,
              formData: result.data.formData,
              languageCode: result.data.languageCode,
              gallery: result.data.gallery
            }, widgetServiceBaseUrl);
          }
        }
      } catch (error) {
        console.error('Chat Widget - Polling error:', error);
      }
    }, POLLING_INTERVAL_MS);
  };

  // Send message function. `contact` carries the welcome-screen guest details
  // (guestPhone / guestEmail) and the language of the opening message; both ride along as metadata.
  const sendMessage = async (message, userName, formData, contact) => {
    trackActivity();

    if (!conversationId) {
      conversationId = generateUUID();
      sessionStorage.setItem('chatWidget_conversationId', conversationId);
      startPolling();
    }

    const postUrl = `${widgetServiceBaseUrl}/api/widget/messages`;
    const payload = {
      widgetId,
      conversationId,
      message,
      userName,
      timestamp: new Date().toISOString(),
      meta: {
        userAgent: navigator.userAgent,
        referrer: document.referrer,
        ...(contact && contact.guestPhone ? { guestPhone: contact.guestPhone } : {}),
        ...(contact && contact.guestEmail ? { guestEmail: contact.guestEmail } : {}),
        ...(contact && contact.openingLanguage ? { openingLanguage: contact.openingLanguage } : {}),
      },
      ...(formData ? { formData } : {}),
    };

    try {
      const response = await fetch(postUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });


      if (!response.ok) {
        const errorText = await response.text();
        console.error('Chat Widget - API error response:', errorText);
        throw new Error(`HTTP ${response.status}: ${errorText}`);
      }
    } catch (error) {
      console.error('Chat Widget - Send message error:', error);
      throw error;
    }
  };

  // Expose messaging functions (for iframe communication)
  window.__CHATWIDGET__ = window.__CHATWIDGET__ || {};
  window.__CHATWIDGET__.sendMessage = sendMessage;
  window.__CHATWIDGET__.getConversationId = () => conversationId;
  
  window.addEventListener('message', (event) => {
    // Allow messages from the widget service iframe to any parent window
    // const isLocalhost = event.origin.startsWith('http://localhost:')
    // const isExpectedOrigin = event.origin === widgetServiceBaseUrl;
    
    // For cross-origin embedding, we need to allow messages from the widget service iframe
    // regardless of where the parent window is hosted
    // if (!isLocalhost && !isExpectedOrigin) {
    //   return;
    // }

    if (event.data && event.data.type === MESSAGE_TYPES.SEND_MESSAGE) {
      const { message, userName, formData, guestPhone, guestEmail, openingLanguage } = event.data;
      if (message && typeof message === 'string') {
        sendMessage(message, userName, formData, { guestPhone, guestEmail, openingLanguage }).catch(error => {
          console.error('Chat Widget - Failed to send message via postMessage:', error);
        });
      }
    }

    // The hotel's button image and bubble. The iframe loads the widget config on
    // every page anyway, so it hands them over and this script asks for nothing.
    if (
      event.data &&
      event.data.type === MESSAGE_TYPES.LAUNCHER &&
      event.source === iframe.contentWindow
    ) {
      applyLauncher(event.data);
    }

    // Handle chat reset from iframe
    if (event.data && event.data.type === MESSAGE_TYPES.RESET_CHAT) {
      clearSessionOnLoad();
    }

    // Handle widget resize requests from iframe
    if (event.data && event.data.type === MESSAGE_TYPES.RESIZE_WIDGET) {
      const { height, width } = event.data;
      if (iframe) {
        // On mobile, the CSS media query controls sizing — do not apply inline
        // width/height from the iframe, otherwise it would override the
        // near-fullscreen mobile layout.
        const isMobileViewport = window.matchMedia('(max-width: 640px)').matches;
        if (isMobileViewport) {
          iframe.style.width = '';
          iframe.style.height = '';
          return;
        }

        // Handle height changes
        if (height && typeof height === 'number') {
          const minHeight = 500;
          const maxHeight = 700;
          const newHeight = Math.max(minHeight, Math.min(maxHeight, height));
          iframe.style.height = `${newHeight}px`;
        }

        // Handle width changes
        if (width && typeof width === 'number') {
          const minWidth = 350;
          const maxWidth = 450;
          const newWidth = Math.max(minWidth, Math.min(maxWidth, width));
          iframe.style.width = `${newWidth}px`;
        }
      }
    }
  });
  // === MESSAGING INTEGRATION BLOCK END ===

  // Create and inject styles
  const styles = `
    #chat-widget-button {
      position: fixed;
      bottom: max(20px, env(safe-area-inset-bottom));
      right: max(20px, env(safe-area-inset-right));
      width: 60px;
      height: 60px;
      background: ${buttonColors.primary};
      border: none;
      border-radius: 50%;
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 24px;
      color: white;
      z-index: 9999;
      transition: all 0.3s ease;
      transform: scale(1);
      box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15);
    }

    #chat-widget-button:hover {
      background: ${buttonColors.primaryLight};
      transform: scale(1.1);
      box-shadow: 0 6px 20px rgba(0, 0, 0, 0.2);
    }

    #chat-widget-button:active {
      transform: scale(0.95);
    }

    /* The size changes at once: the bubble is placed by it */
    #chat-widget-button.has-image {
      transition: transform 0.3s ease;
    }

    /* The hotel's own image: it brings its own shape, so no circle behind it */
    #chat-widget-button.has-image:not(.widget-open) {
      width: 72px;
      height: 72px;
      padding: 0;
      background: transparent;
      border-radius: 0;
      box-shadow: none;
    }

    #chat-widget-button.has-image:not(.widget-open) img {
      width: 100%;
      height: 100%;
      margin: 0;
      border: 0;
      object-fit: contain;
      filter: drop-shadow(0 4px 10px rgba(0, 0, 0, 0.25));
    }

    /* "all: initial" keeps the hotel site's own styles out of the bubble */
    #chat-widget-teaser,
    #chat-widget-teaser button {
      all: initial;
      box-sizing: border-box;
      font-family: Heebo, "Segoe UI", Arial, sans-serif;
      color: #0E1726;
    }

    #chat-widget-teaser {
      position: fixed;
      z-index: 9999;
      display: flex;
      align-items: flex-start;
      max-width: min(280px, calc(100vw - 40px));
      background: #ffffff;
      border-radius: 16px;
      box-shadow: 0 6px 24px rgba(0, 0, 0, 0.18);
      animation: chat-widget-teaser-in 0.3s ease;
    }

    #chat-widget-teaser .chat-widget-teaser-text {
      flex: 1;
      min-width: 0;
      padding: 12px 14px;
      padding-inline-end: 0;
      font-size: 15px;
      line-height: 1.45;
      text-align: start;
      white-space: pre-line;
      overflow-wrap: anywhere;
      cursor: pointer;
    }

    #chat-widget-teaser .chat-widget-teaser-close {
      flex: none;
      width: 36px;
      height: 36px;
      font-size: 14px;
      line-height: 36px;
      text-align: center;
      color: #5b6675;
      cursor: pointer;
    }

    #chat-widget-teaser button:focus-visible {
      outline: 2px solid ${buttonColors.primary};
      outline-offset: -2px;
      border-radius: 16px;
    }

    @keyframes chat-widget-teaser-in {
      from { opacity: 0; transform: translateY(8px); }
      to { opacity: 1; transform: none; }
    }

    @media (prefers-reduced-motion: reduce) {
      #chat-widget-teaser { animation: none; }
    }

    #chat-widget-iframe {
      position: fixed;
      bottom: 90px;
      right: 20px;
      width: 380px;
      height: 640px;
      max-height: calc(100vh - 110px);
      border: 1px solid rgba(0, 0, 0, 1);
      border-radius: 16px;
      box-shadow: 0 8px 12px rgba(0, 0, 0, 0.2);
      z-index: 9998;
      background: rgba(255, 255, 255, 0.1);
      backdrop-filter: blur(20px);
      -webkit-backdrop-filter: blur(20px);
      transition: opacity 0.3s ease, transform 0.3s ease;
      opacity: 0;
      transform: translateY(20px) scale(0.95);
      pointer-events: none;
      color-scheme: light;
    }

    #chat-widget-iframe.open {
      opacity: 1;
      transform: translateY(0) scale(1);
      pointer-events: all;
      border: 1px solid rgba(0, 0, 0, 0.25);
    }

    /* Mobile responsive — covers all common iPhones (375-430px) and Androids (360-412px).
       Edge-to-edge fullscreen so the keyboard doesn't fight with margins.
       100dvh handles iOS Safari URL bar. */
    @media (max-width: 640px) {
      #chat-widget-iframe {
        top: 0 !important;
        left: 0 !important;
        right: auto !important;
        bottom: auto !important;
        width: 100vw !important;
        height: 100dvh !important;
        max-height: none !important;
        max-width: none !important;
        border-radius: 0 !important;
        border: none !important;
        box-shadow: none !important;
        backdrop-filter: none !important;
        -webkit-backdrop-filter: none !important;
      }

      #chat-widget-iframe.open {
        border: none !important;
      }

      #chat-widget-button {
        bottom: max(16px, env(safe-area-inset-bottom, 0px));
        right: max(16px, env(safe-area-inset-right, 0px));
        width: 56px;
        height: 56px;
        font-size: 22px;
      }

      /* When widget is open + fullscreen, move the close button to the top-right
         so it doesn't sit on top of the chat input/send button at the bottom. */
      #chat-widget-button.widget-open {
        bottom: auto !important;
        right: max(12px, env(safe-area-inset-right, 0px)) !important;
        top: max(12px, env(safe-area-inset-top, 0px)) !important;
        width: 40px;
        height: 40px;
        font-size: 18px;
        background: rgba(0, 0, 0, 0.45) !important;
        backdrop-filter: blur(8px);
        -webkit-backdrop-filter: blur(8px);
        box-shadow: 0 2px 8px rgba(0, 0, 0, 0.25);
      }

      #chat-widget-button.widget-open:hover {
        background: rgba(0, 0, 0, 0.6) !important;
      }
    }

    /* Dark mode support */
    @media (prefers-color-scheme: dark) {
      #chat-widget-iframe {
        background: rgba(26, 26, 26, 0.95);
        border: 1px solid rgba(255, 255, 255, 0.2);
      }
    }
  `;

  // Inject styles into the page
  const styleSheet = document.createElement("style");
  styleSheet.type = "text/css";
  styleSheet.innerText = styles;
  document.head.appendChild(styleSheet);

  // The hotel's button image and the bubble next to the button (see MESSAGE_TYPES.LAUNCHER)
  const TEASER_DISMISSED_KEY = 'chatWidget_teaserDismissed';
  const loadedAt = Date.now();
  let buttonImageUrl = null;
  let teaserTimer = null;
  let teaserElement = null;
  let isOpen = false;

  function showButtonIcon() {
    const img = document.createElement("img");
    img.alt = "Chat";
    if (buttonImageUrl) {
      img.src = buttonImageUrl;
    } else {
      img.src = `${widgetServiceBaseUrl}/chat-icon.png`;
      img.style.cssText = "width: 32px; height: 32px; object-fit: contain;";
    }
    button.classList.toggle("has-image", Boolean(buttonImageUrl));
    button.textContent = "";
    button.appendChild(img);
  }

  // Closing the bubble or opening the chat ends it for this visit
  function dismissTeaser() {
    clearTimeout(teaserTimer);
    if (teaserElement) {
      if (teaserElement.contains(document.activeElement)) button.focus();
      teaserElement.remove();
      teaserElement = null;
    }
    try {
      sessionStorage.setItem(TEASER_DISMISSED_KEY, widgetId);
    } catch {
      // Storage is full: the bubble may come back, but the chat must still open
    }
  }

  // Above the button and on its side of the screen, wherever the hotel's site moved it
  function placeTeaser() {
    const style = getComputedStyle(button);
    const offset = (side) =>
      parseFloat(style.getPropertyValue(side)) + parseFloat(style.getPropertyValue(`margin-${side}`));
    const side = offset("left") < offset("right") ? "left" : "right";
    teaserElement.style[side] = `${offset(side)}px`;
    teaserElement.style.bottom = `${offset("bottom") + button.offsetHeight + 10}px`;
  }

  function showTeaser(teaser) {
    teaserElement = document.createElement("div");
    teaserElement.id = "chat-widget-teaser";
    teaserElement.dir = teaser.direction;
    teaserElement.setAttribute("role", "status");

    const text = document.createElement("button");
    text.type = "button";
    text.className = "chat-widget-teaser-text";
    text.textContent = teaser.text;
    text.addEventListener("click", toggleChat);

    const close = document.createElement("button");
    close.type = "button";
    close.className = "chat-widget-teaser-close";
    close.textContent = "✕";
    close.setAttribute("aria-label", teaser.closeLabel);
    close.addEventListener("click", dismissTeaser);

    teaserElement.append(text, close);
    placeTeaser();
    button.before(teaserElement);
  }

  function applyLauncher({ imageUrl, teaser }) {
    if (imageUrl && imageUrl !== buttonImageUrl) {
      // The regular icon stays until the hotel's image is ready, or for good when it fails
      const image = new Image();
      image.onload = () => {
        buttonImageUrl = imageUrl;
        if (!isOpen) showButtonIcon();
        if (teaserElement) placeTeaser();
      };
      image.src = imageUrl;
    }

    clearTimeout(teaserTimer);
    const dismissed = sessionStorage.getItem(TEASER_DISMISSED_KEY) === widgetId;
    if (!teaser || teaserElement || isOpen || dismissed) return;
    const wait = teaser.delaySeconds * 1000 - (Date.now() - loadedAt);
    teaserTimer = setTimeout(() => showTeaser(teaser), Math.max(0, wait));
  }

  // Create the floating button
  const button = document.createElement("button");
  button.id = "chat-widget-button";
  showButtonIcon();
  button.setAttribute("aria-label", "Open chat widget");
  button.setAttribute("title", "Chat with us");

  // Create the iframe
  const iframe = document.createElement("iframe");
  iframe.id = "chat-widget-iframe";
  iframe.setAttribute("aria-label", "Chat widget");
  iframe.setAttribute("title", "Chat widget");
  iframe.setAttribute("frameBorder", "0");
  iframe.style.colorScheme = "light";
  iframe.style.background = "transparent";
  const iframeParams = new URLSearchParams();
  if (widgetId) iframeParams.set('widgetId', widgetId);
  const langValue = widgetLanguage;
  if (langValue) iframeParams.set('lang', langValue);
  const iframeQuery = iframeParams.toString();
  iframe.src = widgetServiceBaseUrl + '/embed-chat' + (iframeQuery ? '?' + iframeQuery : '');

  // Toggle function
  function toggleChat() {
    isOpen = !isOpen;

    if (isOpen) {
      trackActivity();
      dismissTeaser();
      
      iframe.classList.add("open");
      button.classList.add("widget-open");
      button.innerHTML = '<span style="color: #ffffff;">✕</span>';
      button.setAttribute("aria-label", "Close chat widget");
      button.setAttribute("title", "Close chat");
    } else {
      iframe.classList.remove("open");
      button.classList.remove("widget-open");
      showButtonIcon();
      button.setAttribute("aria-label", "Open chat widget");
      button.setAttribute("title", "Chat with us");
    }
  }

  button.addEventListener("click", toggleChat);

  // When rotating from desktop to mobile viewport, drop any inline width/height
  // set by previous resize messages so the mobile CSS media query takes effect.
  const mobileMediaQuery = window.matchMedia('(max-width: 640px)');
  const handleViewportChange = (event) => {
    if (event.matches && iframe) {
      iframe.style.width = '';
      iframe.style.height = '';
    }
  };
  if (mobileMediaQuery.addEventListener) {
    mobileMediaQuery.addEventListener('change', handleViewportChange);
  } else if (mobileMediaQuery.addListener) {
    // Safari < 14 fallback
    mobileMediaQuery.addListener(handleViewportChange);
  }

  document.addEventListener("keydown", function (event) {
    if (event.key === "Escape" && isOpen) {
      toggleChat();
    }
  });

  // Add elements to the page when DOM is ready
  function addElementsToPage() {
    document.body.appendChild(button);
    document.body.appendChild(iframe);
  }

  // Initialize when DOM is ready
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", addElementsToPage);
  } else {
    addElementsToPage();
  }

  // Cleanup when page is about to unload
  window.addEventListener('beforeunload', () => {
    if (inactivityTimer) {
      clearTimeout(inactivityTimer);
    }
    stopPolling();
  });

  // Expose public API
  window.ChatWidget = {
    open: function () {
      if (!isOpen) toggleChat();
    },
    close: function () {
      if (isOpen) toggleChat();
    },
    toggle: toggleChat,
    isOpen: function () {
      return isOpen;
    }
  };
})();
