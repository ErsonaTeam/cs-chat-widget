"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import LoadingSpinner from "./LoadingSpinner";
import {
  FattalHotel,
  FattalRoom,
  FattalRoomPackage,
  FattalPackagePrice,
  WidgetListing,
  WidgetFormId,
  WidgetGallery,
} from "@/types/message-types";
import HotelCarousel from "./HotelCarousel";
import FattalRoomCarousel from "./FattalRoomCarousel";
import FattalRoomDetailView from "./FattalRoomDetailView";
import ListingCarousel from "./ListingCarousel";
import ListingDetailView from "./ListingDetailView";
import ContactForm from "./ContactForm";
import FattalIdCollectForm from "./FattalIdCollectForm";
import FattalOtpVerifyForm from "./FattalOtpVerifyForm";
import FattalCancellationForm from "./FattalCancellationForm";
import FattalContactUpdateForm from "./FattalContactUpdateForm";
import GuestDetailsForm from "./GuestDetailsForm";
import BookingGuestDetailsForm from "./BookingGuestDetailsForm";
import GalleryCard from "./GalleryCard";
import GalleryLightbox from "./GalleryLightbox";
import {
  Language,
  t,
  formatPrice as formatPriceI18n,
  parseLanguageCode,
} from "@/utils/i18n";
import { getTheme } from "@/config/theme-config";
import type { WidgetConfig, QuickActionId } from "@/config/widget-config";
import { getQuickActionPrompt } from "@/config/quick-actions";
import {
  collectsDetails,
  generateGuestName,
  getOpeningLanguage,
  getOpeningMessage,
  getOpeningReplies,
  isGeneratedGuestName,
  nameFromForm,
  showsQuickActionsOnWelcome,
} from "@/config/opening";

// Shell components
import WidgetShell from "./shell/WidgetShell";
import WelcomeScreen, { type CollectedContact } from "./shell/WelcomeScreen";
import ChatHeader from "./shell/ChatHeader";
import MessageBubble from "./shell/MessageBubble";
import Composer from "./shell/Composer";
import LanguageSelector from "./shell/LanguageSelector";
import OpeningReplies from "./shell/OpeningReplies";

interface Message {
  id: string;
  text: string;
  sender: "user" | "bot";
  timestamp: Date;
  direction: "ltr" | "rtl";
  hotelOptions?: FattalHotel[];
  roomSearchResults?: FattalRoom[];
  listingOptions?: WidgetListing[];
  formId?: string;
  formData?: Record<string, unknown>;
  languageCode?: string;
  gallery?: WidgetGallery | null;
}

const HEBREW_REGEX = /[֐-׿]/;
const POLLING_INTERVAL_MS = 2500;
const INACTIVITY_TIMEOUT_MS = 60 * 60 * 1000; // 1 hour

const detectTextDirection = (text: string): "ltr" | "rtl" => {
  // The first letter decides: a message may start with a number, an emoji or a bracket
  const firstLetter = text.match(/\p{L}/u)?.[0] ?? "";
  return HEBREW_REGEX.test(firstLetter) ? "rtl" : "ltr";
};

interface FullPageChatWidgetProps {
  config: WidgetConfig;
  langOverride?: string | null;
}

export default function FullPageChatWidget({
  config,
  langOverride,
}: FullPageChatWidgetProps) {
  const widgetTheme = getTheme(config.selectedTheme);
  const initialLang: Language = langOverride
    ? parseLanguageCode(langOverride)
    : config.defaultLanguage;

  const openingMessage = (lang: Language, guestName: string): Message => ({
    id: Date.now().toString() + "-welcome",
    sender: "bot",
    timestamp: new Date(),
    ...getOpeningMessage(config, widgetTheme, lang, guestName),
  });
  // A hotel that asks for no details gets no details screen: the chat is open from the start.
  const opensStraight = !collectsDetails(config);

  const [userName, setUserName] = useState<string>(() =>
    opensStraight ? generateGuestName(initialLang) : ""
  );
  // The name the guest typed; stays empty when they gave none (userName is then generated).
  const [nameInput, setNameInput] = useState<string>("");
  // Guest contact collected on the welcome screen (SCRUM-1089). Forwarded to the
  // encoder via meta so it can be persisted on the conversation (SCRUM-1090).
  const [collectedContact, setCollectedContact] = useState<CollectedContact>(
    {}
  );
  const [messages, setMessages] = useState<Message[]>(() =>
    opensStraight ? [openingMessage(initialLang, "")] : []
  );
  const [inputMessage, setInputMessage] = useState<string>("");
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [selectedFattalRooms, setSelectedFattalRooms] = useState<
    Map<number, FattalRoom>
  >(new Map());
  const [selectedListing, setSelectedListing] = useState<WidgetListing | null>(
    null
  );
  const [lightbox, setLightbox] = useState<{
    gallery: WidgetGallery;
    index: number;
  } | null>(null);
  const [currentLang, setCurrentLang] = useState<Language>(initialLang);
  const themeText = widgetTheme.text[currentLang];

  // Direction derived from current language
  const direction: "ltr" | "rtl" = currentLang === "HE" ? "rtl" : "ltr";

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const conversationIdRef = useRef<string | null>(null);
  const pollingIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const lastActivityRef = useRef<number>(Date.now());
  const epochRef = useRef(0);
  const welcomeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Auto-scroll to bottom when new messages arrive
  useEffect(() => {
    // A long opening message is read from its start
    if (messages.length < 2) return;
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const stopPolling = useCallback(() => {
    if (pollingIntervalRef.current) {
      clearInterval(pollingIntervalRef.current);
      pollingIntervalRef.current = null;
    }
  }, []);

  const startPolling = useCallback(
    (conversationId: string) => {
      stopPolling();
      pollingIntervalRef.current = setInterval(async () => {
        const myEpoch = epochRef.current;
        if (Date.now() - lastActivityRef.current > INACTIVITY_TIMEOUT_MS) {
          stopPolling();
          return;
        }
        try {
          const res = await fetch(
            `/api/widget/poll?conversationId=${conversationId}`
          );
          if (!res.ok) return;
          if (epochRef.current !== myEpoch) return;
          const body = await res.json();
          const data = body.data; // unwrap from { success, data }
          if (
            !data?.message &&
            !data?.hotelOptions &&
            !data?.listingOptions &&
            !data?.roomSearchResults &&
            !data?.formId &&
            !data?.gallery
          )
            return;
          if (data.languageCode) setCurrentLang(parseLanguageCode(data.languageCode));
          setMessages((prev) => [
            ...prev,
            {
              id: Date.now().toString() + "-agent",
              text: data.message ?? "",
              sender: "bot",
              timestamp: new Date(),
              direction: detectTextDirection(data.message ?? ""),
              hotelOptions: data.hotelOptions ?? undefined,
              roomSearchResults: data.roomSearchResults ?? undefined,
              listingOptions: data.listingOptions ?? undefined,
              formId: data.formId ?? undefined,
              formData: data.formData ?? undefined,
              languageCode: data.languageCode ?? undefined,
              gallery: data.gallery ?? undefined,
            },
          ]);
          setIsLoading(false);
          lastActivityRef.current = Date.now();
          setTimeout(() => inputRef.current?.focus(), 0);
        } catch {
          // silently ignore polling errors
        }
      }, POLLING_INTERVAL_MS);
    },
    [stopPolling]
  );

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      stopPolling();
      if (welcomeTimerRef.current) clearTimeout(welcomeTimerRef.current);
    };
  }, [stopPolling]);

  const sendMessageToAPI = useCallback(
    async (
      message: string,
      currentUserName: string,
      formData?: Record<string, string | boolean>,
      contact: CollectedContact = collectedContact
    ) => {
      if (!conversationIdRef.current) {
        conversationIdRef.current = crypto.randomUUID();
        startPolling(conversationIdRef.current);
      }
      lastActivityRef.current = Date.now();
      try {
        const res = await fetch("/api/widget/messages", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            widgetId: config.widgetId,
            conversationId: conversationIdRef.current,
            message,
            userName: currentUserName,
            timestamp: new Date().toISOString(),
            // Welcome-screen contact (SCRUM-1089) travels as conversation metadata
            // so the encoder persists it on the conversation (SCRUM-1090).
            meta: {
              openingLanguage: getOpeningLanguage(config, currentLang),
              ...(contact.phone ? { guestPhone: contact.phone } : {}),
              ...(contact.email ? { guestEmail: contact.email } : {}),
            },
            ...(formData ? { formData } : {}),
          }),
        });
        if (!res.ok) {
          setIsLoading(false);
        }
      } catch {
        setIsLoading(false);
      }
    },
    [config, startPolling, collectedContact, currentLang]
  );

  // Post a user bubble and forward to encoder — shared by text submit and quick actions
  const postUserMessage = useCallback(
    async (
      text: string,
      senderName: string = userName,
      contact?: CollectedContact
    ) => {
      const userMessage: Message = {
        id: Date.now().toString(),
        text,
        sender: "user",
        timestamp: new Date(),
        direction: detectTextDirection(text),
      };
      setMessages((prev) => [...prev, userMessage]);
      setIsLoading(true);
      await sendMessageToAPI(text, senderName, undefined, contact);
      // isLoading stays true until poll receives response
    },
    [sendMessageToAPI, userName]
  );

  // Open the chat with the opening message, and send the first message when there is one
  const startChat = (
    guestName: string,
    contact: CollectedContact = {},
    firstMessage?: string
  ) => {
    const name = guestName || generateGuestName(currentLang);
    setUserName(name);
    setCollectedContact(contact);
    setMessages([openingMessage(currentLang, guestName)]);
    if (firstMessage) void postUserMessage(firstMessage, name, contact);
  };

  const handleSkipDetails = () => {
    setNameInput("");
    startChat("");
  };

  // Until the guest writes, the opening message follows the chosen language
  const handleLanguageChange = (lang: Language) => {
    setCurrentLang(lang);
    setMessages((prev) =>
      prev.length === 1 ? [openingMessage(lang, nameInput.trim())] : prev
    );
  };

  // Handle message submission from Composer (no event — Composer calls onSubmit: () => void)
  const handleMessageSubmit = () => {
    if (!inputMessage.trim()) return;
    const text = inputMessage.trim();
    setInputMessage("");
    void postUserMessage(text);
  };

  // Reset chat (no postMessage — standalone full-page widget)
  const resetChat = () => {
    stopPolling();
    epochRef.current += 1;
    conversationIdRef.current = null;
    setUserName(opensStraight ? generateGuestName(currentLang) : "");
    setMessages(opensStraight ? [openingMessage(currentLang, "")] : []);
    setNameInput("");
    setCollectedContact({});
    setIsLoading(false);
    setSelectedFattalRooms(new Map());
    setSelectedListing(null);
  };

  const getFormSubmittedMessage = (
    formData: Record<string, string | boolean>
  ): string => {
    const formType = formData.formType as string | undefined;
    switch (formType) {
      case WidgetFormId.FATTAL_ID_COLLECT:
        return t(currentLang, "fattalIdSubmitted");
      case WidgetFormId.FATTAL_OTP_VERIFY:
        return t(currentLang, "fattalOtpSubmitted");
      case WidgetFormId.FATTAL_CANCELLATION_CONFIRM:
        return formData.confirmed
          ? t(currentLang, "fattalCancelConfirmed")
          : t(currentLang, "fattalCancelDeclined");
      case WidgetFormId.FATTAL_CONTACT_UPDATE:
        return t(currentLang, "fattalContactUpdateSubmitted");
      case WidgetFormId.GUESTY_GUEST_DETAILS:
        return t(currentLang, "guestyGuestDetailsSubmitted");
      case WidgetFormId.GUEST_DETAILS:
        return t(currentLang, "guestDetailsSubmitted");
      default:
        return t(currentLang, "contactFormSubmitted");
    }
  };

  // Handle contact form submission
  const handleContactFormSubmit = async (
    formData: Record<string, string | boolean>
  ) => {
    if (isLoading) return;

    const submittedMessage = getFormSubmittedMessage(formData);
    const userMessage: Message = {
      id: Date.now().toString(),
      text: submittedMessage,
      sender: "user",
      timestamp: new Date(),
      direction: detectTextDirection(submittedMessage),
    };

    setMessages((prev) => [...prev, userMessage]);
    setIsLoading(true);

    // A form in the chat gives the real name of a guest who started without one
    const name =
      (isGeneratedGuestName(userName) && nameFromForm(formData)) || userName;
    setUserName(name);
    await sendMessageToAPI(submittedMessage, name, formData);
    // isLoading stays true until poll receives response
  };

  // Handle hotel selection
  const handleSelectHotel = async (hotel: FattalHotel) => {
    if (isLoading) return;

    const userMessage: Message = {
      id: Date.now().toString(),
      text: hotel.hotelName,
      sender: "user",
      timestamp: new Date(),
      direction: detectTextDirection(hotel.hotelName),
    };

    setMessages((prev) => [...prev, userMessage]);
    setIsLoading(true);

    await sendMessageToAPI(hotel.hotelName, userName);
    // isLoading stays true until poll receives response
  };

  const handleSelectFattalRoom = (messageIndex: number, room: FattalRoom) => {
    setSelectedFattalRooms((prev) => {
      const next = new Map(prev);
      next.set(messageIndex, room);
      return next;
    });
  };

  const handleBackFromFattalRoom = (messageIndex: number) => {
    setSelectedFattalRooms((prev) => {
      const next = new Map(prev);
      next.delete(messageIndex);
      return next;
    });
  };

  const handleConfirmFattalRoom = async (
    messageIndex: number,
    room: FattalRoom,
    selectedPackage: FattalRoomPackage,
    selectedPrice: FattalPackagePrice,
    isClubMember: boolean
  ) => {
    if (isLoading) return;

    const displayPrice =
      isClubMember && selectedPrice.clubTotalPrice
        ? selectedPrice.clubTotalPrice
        : selectedPrice.totalPrice;

    const selectionMessage =
      `${t(currentLang, "bookingIntro")}\n` +
      `${t(currentLang, "roomLabel")}: ${room.name}\n` +
      `${t(currentLang, "packageLabel")}: ${selectedPackage.packageName}\n` +
      `${t(currentLang, "hostingTypeLabel")}: ${selectedPrice.hostingBase}\n` +
      `${isClubMember ? t(currentLang, "clubMemberYes") + "\n" : ""}` +
      `${t(currentLang, "priceLabel")}: ${formatPriceI18n(displayPrice, currentLang)} ₪`;

    const userMessage: Message = {
      id: Date.now().toString(),
      text: selectionMessage,
      sender: "user",
      timestamp: new Date(),
      direction: currentLang === "HE" ? "rtl" : "ltr",
    };

    setMessages((prev) => [...prev, userMessage]);
    setSelectedFattalRooms((prev) => {
      const next = new Map(prev);
      next.delete(messageIndex);
      return next;
    });
    setIsLoading(true);

    await sendMessageToAPI(selectionMessage, userName);
    // isLoading stays true until poll receives response
  };

  const handleViewListingDetails = (listing: WidgetListing) => {
    setSelectedListing(listing);
  };

  const handleBackFromListingDetail = () => {
    setSelectedListing(null);
  };

  const handleSelectListing = async (listing: WidgetListing) => {
    if (isLoading) return;

    const userMessage: Message = {
      id: Date.now().toString(),
      text: listing.name,
      sender: "user",
      timestamp: new Date(),
      direction: detectTextDirection(listing.name),
    };

    setMessages((prev) => [...prev, userMessage]);
    setSelectedListing(null);
    setIsLoading(true);

    await sendMessageToAPI(listing.name, userName);
    // isLoading stays true until poll receives response
  };

  // ── Welcome screen ──────────────────────────────────────────────────────────
  // Single WidgetShell wraps both states; AnimatePresence morphs welcome -> chat
  // (welcome card scales up and fades out, chat fades in). Background image only
  // renders on welcome state.
  return (
    <WidgetShell
      theme={widgetTheme}
      showBackground={!userName}
      backgroundImageUrl={!userName ? config.backgroundImageUrl : null}
      direction={direction}
    >
      <AnimatePresence mode="wait" initial={false}>
        {!userName ? (
          <motion.div
            key="welcome"
            className="h-full"
            exit={{ scale: 1.08, opacity: 0 }}
            transition={{ duration: 0.35, ease: [0.32, 0.72, 0, 1] }}
          >
            <WelcomeScreen
              theme={widgetTheme}
              hotelName={config.hotelName}
              logoUrl={config.logoUrl}
              lang={currentLang}
              nameInput={nameInput}
              onNameInputChange={setNameInput}
              onStart={(contact) => startChat(nameInput.trim(), contact)}
              onSkip={handleSkipDetails}
              showName={config.showName}
              nameRequired={config.nameRequired}
              showEmail={config.showEmail}
              emailRequired={config.emailRequired}
              showPhone={config.showPhone}
              phoneRequired={config.phoneRequired}
              quickActionsEnabled={showsQuickActionsOnWelcome(config, currentLang)}
              enabledQuickActions={config.enabledQuickActions}
              onQuickAction={(id: QuickActionId, contact) =>
                startChat(
                  nameInput.trim(),
                  contact,
                  getQuickActionPrompt(id, currentLang)
                )
              }
              rightSlot={
                config.showLanguageSelector ? (
                  <LanguageSelector
                    current={currentLang}
                    enabled={config.enabledLanguages}
                    onChange={setCurrentLang}
                  />
                ) : undefined
              }
            />
          </motion.div>
        ) : (
          <motion.div
            key="chat"
            className="h-full flex flex-col"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.25, delay: 0.05 }}
          >
            <ChatHeader
        theme={widgetTheme}
        hotelName={config.headerTitle?.[currentLang] ?? config.hotelName}
        logoUrl={config.logoUrl}
        lang={currentLang}
        onReset={resetChat}
        rightSlot={
          config.showLanguageSelector ? (
            <LanguageSelector
              current={currentLang}
              enabled={config.enabledLanguages}
              onChange={handleLanguageChange}
            />
          ) : undefined
        }
      />

      {/* Message list */}
      <div
        className="flex-1 overflow-y-auto px-3 py-4 space-y-4 bg-background"
        aria-live="polite"
        aria-atomic="false"
      >
        <AnimatePresence initial={false}>
          {messages.map((message, index) => (
            <motion.div
              key={message.id}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.18 }}
            >
              <MessageBubble
                sender={message.sender}
                text={message.text}
                timestamp={message.timestamp}
                direction={message.direction}
              >
                {/* Form rendering based on formId */}
                {message.formId === WidgetFormId.CONTACT_INFO && (
                  <ContactForm
                    lang={currentLang}
                    askName={isGeneratedGuestName(userName)}
                    onSubmit={handleContactFormSubmit}
                    disabled={isLoading}
                  />
                )}
                {message.formId === WidgetFormId.FATTAL_ID_COLLECT && (
                  <FattalIdCollectForm
                    lang={currentLang}
                    onSubmit={handleContactFormSubmit}
                    disabled={isLoading}
                  />
                )}
                {message.formId === WidgetFormId.FATTAL_OTP_VERIFY && (
                  <FattalOtpVerifyForm
                    lang={currentLang}
                    onSubmit={handleContactFormSubmit}
                    disabled={isLoading}
                  />
                )}
                {message.formId === WidgetFormId.FATTAL_CANCELLATION_CONFIRM && (
                  <FattalCancellationForm
                    lang={currentLang}
                    onSubmit={handleContactFormSubmit}
                    disabled={isLoading}
                    formData={
                      message.formData as React.ComponentProps<
                        typeof FattalCancellationForm
                      >["formData"]
                    }
                  />
                )}
                {message.formId === WidgetFormId.FATTAL_CONTACT_UPDATE && (
                  <FattalContactUpdateForm
                    lang={currentLang}
                    onSubmit={
                      handleContactFormSubmit as React.ComponentProps<
                        typeof FattalContactUpdateForm
                      >["onSubmit"]
                    }
                    disabled={isLoading}
                    formData={
                      message.formData as React.ComponentProps<
                        typeof FattalContactUpdateForm
                      >["formData"]
                    }
                  />
                )}
                {message.formId === WidgetFormId.GUESTY_GUEST_DETAILS && (
                  <GuestDetailsForm
                    lang={currentLang}
                    onSubmit={handleContactFormSubmit}
                    disabled={isLoading}
                    formData={
                      message.formData as React.ComponentProps<
                        typeof GuestDetailsForm
                      >["formData"]
                    }
                  />
                )}
                {message.formId === WidgetFormId.GUEST_DETAILS && (
                  <BookingGuestDetailsForm
                    lang={currentLang}
                    onSubmit={handleContactFormSubmit}
                    disabled={isLoading}
                    formData={
                      message.formData as React.ComponentProps<
                        typeof BookingGuestDetailsForm
                      >["formData"]
                    }
                  />
                )}

                {/* Hotel Carousel (Fattal) */}
                {message.hotelOptions && message.hotelOptions.length > 0 && (
                  <HotelCarousel
                    hotels={message.hotelOptions}
                    onSelectHotel={handleSelectHotel}
                    lang={currentLang}
                  />
                )}

                {/* Fattal Room Carousel or Detail View */}
                {message.roomSearchResults &&
                  message.roomSearchResults.length > 0 && (
                    <>
                      {selectedFattalRooms.get(index) ? (
                        <FattalRoomDetailView
                          room={selectedFattalRooms.get(index)!}
                          onConfirm={(room, pkg, price, isClubMember) =>
                            handleConfirmFattalRoom(
                              index,
                              room,
                              pkg,
                              price,
                              isClubMember
                            )
                          }
                          onBack={() => handleBackFromFattalRoom(index)}
                          lang={currentLang}
                        />
                      ) : (
                        <FattalRoomCarousel
                          rooms={message.roomSearchResults}
                          onSelectRoom={(room) =>
                            handleSelectFattalRoom(index, room)
                          }
                          lang={currentLang}
                        />
                      )}
                    </>
                  )}

                {/* Listing Carousel or Detail View */}
                {message.listingOptions &&
                  message.listingOptions.length > 0 && (
                    <>
                      {selectedListing ? (
                        <ListingDetailView
                          listing={selectedListing}
                          onSelect={handleSelectListing}
                          onBack={handleBackFromListingDetail}
                          lang={currentLang}
                        />
                      ) : (
                        <ListingCarousel
                          listings={message.listingOptions}
                          onViewDetails={handleViewListingDetails}
                          lang={currentLang}
                        />
                      )}
                    </>
                  )}
                {/* Gallery Card (opens lightbox) */}
                {message.gallery && (
                  <GalleryCard
                    gallery={message.gallery}
                    lang={currentLang}
                    onOpen={(i) =>
                      setLightbox({ gallery: message.gallery!, index: i })
                    }
                  />
                )}
              </MessageBubble>
            </motion.div>
          ))}
          {messages.length === 1 && !isLoading && (
            <OpeningReplies
              key="opening-replies"
              replies={getOpeningReplies(config, currentLang)}
              onSelect={(text) => void postUserMessage(text)}
            />
          )}
          {isLoading && (
            <div className="flex justify-start">
              <LoadingSpinner />
            </div>
          )}
        </AnimatePresence>
        <div ref={messagesEndRef} />
      </div>

      <Composer
        value={inputMessage}
        onChange={setInputMessage}
        onSubmit={handleMessageSubmit}
        placeholder={themeText.inputPlaceholder}
        disabled={isLoading}
        direction={direction}
        formLabel={currentLang === "HE" ? "כתיבת הודעה" : "Message composer"}
      />
          </motion.div>
        )}
      </AnimatePresence>

      {/* Gallery Lightbox (single instance, overlays everything regardless of state) */}
      {lightbox && (
        <GalleryLightbox
          gallery={lightbox.gallery}
          startIndex={lightbox.index}
          lang={currentLang}
          onClose={() => setLightbox(null)}
        />
      )}
    </WidgetShell>
  );
}
