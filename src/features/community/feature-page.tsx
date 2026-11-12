import type { PropsWithChildren } from 'react';
import { KeyboardAvoidingView,Platform,ScrollView,View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { Button, PageHeader, type IconName } from '@/design/primitives';
import { useTheme } from '@/design/theme';
import { tr } from '@/i18n';
export function FeaturePage({title,subtitle,icon,children,onTouch}:PropsWithChildren<{title:string;subtitle:string;icon:IconName;onTouch?:()=>void}>){const t=useTheme();return <SafeAreaView style={{flex:1,backgroundColor:t.color.background}} onTouchStart={onTouch}><KeyboardAvoidingView style={{flex:1}} behavior={Platform.OS==='ios'?'padding':undefined}><ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={{padding:24,paddingBottom:40}}><View style={{width:'100%',maxWidth:850,alignSelf:'center',gap:20}}><Button title={tr('Back')} icon="arrow-left" secondary onPress={()=>router.canGoBack()?router.back():router.replace('/')}/><PageHeader title={title} subtitle={subtitle} icon={icon}/>{children}</View></ScrollView></KeyboardAvoidingView></SafeAreaView>;}
