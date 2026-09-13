import React, { useState } from 'react';
import { Box, Text, useInput } from 'ink';
import { QAPaneProps } from '../types/index.js';

export const QAPane: React.FC<QAPaneProps> = ({ questions, onSubmit }) => {
  const [qIdx, setQIdx] = useState(0);
  const [optIdx, setOptIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});

  const currentQuestion = questions[qIdx];
  const options = currentQuestion ? currentQuestion.options : [];

  useInput((input, key) => {
    if (!currentQuestion) return;

    if (key.upArrow) {
      setOptIdx(prev => (prev - 1 + options.length) % options.length);
    } else if (key.downArrow) {
      setOptIdx(prev => (prev + 1) % options.length);
    } else if (key.leftArrow) {
      // Go to previous question
      setQIdx(prev => Math.max(0, prev - 1));
      setOptIdx(0);
    } else if (key.rightArrow) {
      // Go to next question
      setQIdx(prev => Math.min(questions.length - 1, prev + 1));
      setOptIdx(0);
    } else if (key.return) {
      const selectedOption = options[optIdx];
      const newAnswers = {
        ...answers,
        [currentQuestion.id]: selectedOption
      };
      setAnswers(newAnswers);

      // Check if all questions are answered
      const allAnswered = questions.every(q => q.id in newAnswers || q.id === currentQuestion.id);
      
      if (qIdx < questions.length - 1) {
        setQIdx(prev => prev + 1);
        setOptIdx(0);
      } else if (allAnswered) {
        // If last question and all answered, submit!
        const finalAnswers = { ...newAnswers, [currentQuestion.id]: selectedOption };
        onSubmit(finalAnswers);
      }
    }
  });

  if (questions.length === 0 || !currentQuestion) {
    return null;
  }

  return (
    <Box 
      flexDirection="column" 
      borderStyle="single" 
      borderColor="cyan"
      padding={1}
      width="100%"
    >
      <Box justifyContent="space-between" marginBottom={1}>
        <Text color="cyan" bold>❓ Grok Build Q&A Mode</Text>
        <Text dimColor>Waiting on answers for {questions.length} questions</Text>
      </Box>

      {/* Longer text to read before choosing, such as a plan to approve. */}
      {currentQuestion.detail ? (
        <Box marginBottom={1}>
          <Text>{currentQuestion.detail}</Text>
        </Box>
      ) : null}

      <Box marginBottom={1}>
        <Text bold color="yellow">Question [{qIdx + 1}/{questions.length}]: {currentQuestion.question}</Text>
      </Box>

      {/* Render options list */}
      <Box flexDirection="column" marginBottom={1}>
        {options.map((opt, idx) => {
          const isSelected = idx === optIdx;
          const isAnswered = answers[currentQuestion.id] === opt;
          
          let prefix = '○ ';
          if (isSelected) prefix = '● ';
          if (isAnswered) prefix = '✓ ';

          let color = 'gray';
          if (isSelected) color = 'cyan';
          else if (isAnswered) color = 'green';

          return (
            <Box key={idx} paddingLeft={2}>
              <Text color={color} bold={isSelected}>
                {prefix}{idx + 1} {opt}
              </Text>
            </Box>
          );
        })}
      </Box>

      <Box justifyContent="space-between" marginTop={1}>
        <Text dimColor>↑/↓: navigate options  •  ←/→: switch questions  •  Enter: select</Text>
        {answers[currentQuestion.id] && (
          <Text color="green" bold>Saved: {answers[currentQuestion.id]}</Text>
        )}
      </Box>
    </Box>
  );
};
