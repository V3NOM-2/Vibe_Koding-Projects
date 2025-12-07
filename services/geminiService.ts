import { GoogleGenAI, Type } from "@google/genai";
import { ComicPanelScript, CharacterConfig } from "../types";
import { stripBase64Header } from "../utils";

const API_KEY = process.env.API_KEY || '';

const ai = new GoogleGenAI({ apiKey: API_KEY });

/**
 * Generates the script for the comic strip.
 */
export const generateComicScript = async (
  genre: string,
  plot: string,
  hasCoCharacter: boolean
): Promise<ComicPanelScript[]> => {
  if (!API_KEY) throw new Error("API Key not found");

  const model = "gemini-2.5-flash";
  
  const systemInstruction = `
    You are an expert comic book writer. 
    Your task is to take a plot summary and convert it into a strictly 10-panel comic strip script.
    
    Guidelines:
    1. The story must have a clear beginning, middle, and end within 10 panels.
    2. Focus on visual storytelling.
    3. Include RICH, SUBSTANTIAL dialogue. Avoid short, throwaway lines. Characters should speak in full sentences relevant to the plot.
    4. Describe the visuals vividly, focusing on action, expression, and composition.
    5. The genre is: ${genre}.
    6. Characters: Main Character${hasCoCharacter ? " and Co-Character" : ""}.
    7. For each panel, list EXACTLY which characters are visually present (Main Character, Co-Character, or Both, or None).
  `;

  const prompt = `
    Plot Summary: ${plot}
    
    Generate a JSON array of 10 panels.
  `;

  try {
    const response = await ai.models.generateContent({
      model: model,
      contents: prompt,
      config: {
        systemInstruction: systemInstruction,
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              panelNumber: { type: Type.INTEGER },
              visualDescription: { type: Type.STRING },
              dialogue: { type: Type.STRING },
              charactersPresent: { 
                type: Type.ARRAY, 
                items: { type: Type.STRING },
                description: "List of characters present in this panel (e.g., 'Main Character', 'Co-Character')"
              }
            },
            required: ["panelNumber", "visualDescription", "dialogue", "charactersPresent"]
          }
        }
      }
    });

    const text = response.text;
    if (!text) throw new Error("No script generated");
    
    return JSON.parse(text) as ComicPanelScript[];
  } catch (error) {
    console.error("Script generation error:", error);
    throw new Error("Failed to generate comic script.");
  }
};

/**
 * Generates a single panel image based on the script and reference images.
 */
export const generatePanelImage = async (
  panel: ComicPanelScript,
  genre: string,
  mainChar: CharacterConfig,
  coChar: CharacterConfig
): Promise<string> => {
  if (!API_KEY) throw new Error("API Key not found");

  const model = "gemini-2.5-flash-image";
  const parts: any[] = [];

  // --- Construct Visual Prompts for Consistency ---
  const mainCharDesc = `Main Character wearing a ${mainChar.primaryColor} outfit with ${mainChar.accentColor} accents${mainChar.accessory !== 'none' ? ` and ${mainChar.accessory}` : ''}`;
  
  const coCharDesc = `Co-Character wearing a ${coChar.primaryColor} outfit with ${coChar.accentColor} accents${coChar.accessory !== 'none' ? ` and ${coChar.accessory}` : ''}`;

  // --- Add Reference Images ---
  // Only add reference image if the character is actually in the panel OR if we need to establish context (usually safer to provide main char always if possible, but let's follow script presence to save tokens/confusion if desired. However, for consistency, providing the ref is good. Let's provide ref if available).
  
  // Note: Gemini 2.5 Flash Image works best when you explicitly tell it what the image is.
  
  let refCount = 0;
  let promptText = `Generate a comic book panel image.\nGenre: ${genre}.\nStyle: High-contrast comic book art, thick black outlines, dynamic action pose, bold color scheme.\n\n`;
  
  if (mainChar.preview) {
    parts.push({
      inlineData: {
        mimeType: "image/jpeg",
        data: stripBase64Header(mainChar.preview)
      }
    });
    promptText += `Reference Image 1 is the MAIN CHARACTER.\n`;
    refCount++;
  }

  if (coChar.preview) {
    parts.push({
      inlineData: {
        mimeType: "image/jpeg",
        data: stripBase64Header(coChar.preview)
      }
    });
    promptText += `Reference Image ${refCount + 1} is the CO-CHARACTER.\n`;
  }

  // --- Scene Description ---
  promptText += `\nPanel Description: ${panel.visualDescription}\n`;
  
  // --- Consistency Instructions ---
  promptText += `\nCRITICAL INSTRUCTIONS:\n`;
  
  // Check presence based on script
  const isMainPresent = panel.charactersPresent.some(c => c.toLowerCase().includes('main'));
  const isCoPresent = panel.charactersPresent.some(c => c.toLowerCase().includes('co'));

  if (isMainPresent) {
    promptText += `1. The MAIN CHARACTER IS PRESENT. You MUST depict them as: ${mainCharDesc}. Preserve facial likeness from Reference Image 1.\n`;
  } else {
    promptText += `1. Do NOT include the Main Character in this panel.\n`;
  }

  if (isCoPresent) {
    promptText += `2. The CO-CHARACTER IS PRESENT. You MUST depict them as: ${coCharDesc}. `;
    if (coChar.preview) {
      promptText += `Preserve facial likeness from the reference image.\n`;
    } else {
      promptText += `Generate a consistent face for this character.\n`;
    }
  } else {
    promptText += `2. Do NOT include the Co-Character in this panel.\n`;
  }

  promptText += `3. Do not include speech bubbles or text in the image itself.\n`;

  parts.push({ text: promptText });

  try {
    const response = await ai.models.generateContent({
      model: model,
      contents: { parts: parts },
    });

    const candidates = response.candidates;
    if (!candidates || candidates.length === 0) throw new Error("No image generated");

    const generatedPart = candidates[0].content.parts.find(p => p.inlineData);
    
    if (generatedPart && generatedPart.inlineData) {
      return generatedPart.inlineData.data;
    }

    throw new Error("No image data found in response");
  } catch (error) {
    console.error(`Image generation error for panel ${panel.panelNumber}:`, error);
    throw error;
  }
};